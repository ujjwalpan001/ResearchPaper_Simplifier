import io
import os
import re
import asyncio
import logging
from difflib import SequenceMatcher
from typing import Optional

import fitz  # PyMuPDF
import torch
import docx  # python-docx
from fastapi import FastAPI, File, UploadFile, Form, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from transformers import AutoTokenizer, AutoModelForSeq2SeqLM
from datetime import datetime
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.units import cm
from reportlab.lib.enums import TA_JUSTIFY, TA_CENTER, TA_LEFT
from reportlab.platypus import (
    SimpleDocTemplate, Paragraph, Spacer, HRFlowable, KeepTogether
)
from reportlab.pdfgen import canvas as rl_canvas
import nltk

# Configure logging (must come before any logger usage)
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

# --- Download NLTK data ---
try:
    nltk.data.find('tokenizers/punkt')
except nltk.downloader.DownloadError:
    logger.info("NLTK 'punkt' tokenizer not found. Downloading...")
    nltk.download('punkt')
    logger.info("'punkt' downloaded successfully.")

# --- Model loading ---
BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SAVE_DIR = os.path.join(BASE_DIR, "flan-t5-wikilarge-final")

import threading

device = "cpu"

tokenizer: Optional[AutoTokenizer] = None
model: Optional[AutoModelForSeq2SeqLM] = None
generation_lock = threading.Lock()

MIN_LENGTH_RATIO = 0.70  # Output must be at least 70% of input word count

# --- Pydantic models ---
class SimplifyRequest(BaseModel):
    text: str

class SimplifyResponse(BaseModel):
    simplified: str

# --- FastAPI app ---
app = FastAPI(title="Text Simplifier API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
async def load_model():
    global tokenizer, model, device
    device = "cuda" if torch.cuda.is_available() else "cpu"
    logger.info(f"Loading model from {SAVE_DIR} on device '{device}'...")
    tokenizer = AutoTokenizer.from_pretrained(SAVE_DIR)
    
    if device == "cuda":
        logger.info("Using float16 precision to conserve VRAM.")
        model = AutoModelForSeq2SeqLM.from_pretrained(SAVE_DIR, torch_dtype=torch.float16).to(device)
    else:
        model = AutoModelForSeq2SeqLM.from_pretrained(SAVE_DIR).to(device)
        
    model.eval()
    logger.info("Model loaded successfully.")


def _clean_text(text: str) -> str:
    text = re.sub(r"\s+", " ", text).strip()
    if text:
        text = text[0].upper() + text[1:]
    return text


def _prompt_prefix() -> str:
    return (
        "Simplify the following academic text into plain, easy English while preserving meaning. "
        "Keep technical terms if needed, but use simpler wording and shorter sentences. "
        "Output only the simplified text.\n\n"
    )


def _count_tokens(s: str) -> int:
    _ensure_loaded()
    return int(tokenizer(s, return_tensors="pt", truncation=False)["input_ids"].shape[1])


def _split_into_chunks(text: str, max_input_tokens: int = 480):
    """Split text so that (prompt + chunk) fits within model max_length (512)."""
    _ensure_loaded()
    prefix = _prompt_prefix()
    prefix_tokens = _count_tokens(prefix)
    budget = max(32, max_input_tokens - prefix_tokens)

    sentences = re.split(r"(?<=[.!?])\s+", text.strip())
    chunks: list[str] = []
    current: list[str] = []

    for sent in sentences:
        sent = sent.strip()
        if not sent:
            continue
        candidate = (" ".join(current + [sent])).strip()
        if _count_tokens(candidate) <= budget:
            current.append(sent)
            continue
        if current:
            chunks.append(" ".join(current).strip())
            current = [sent]
        else:
            words = sent.split()
            buf: list[str] = []
            for w in words:
                cand2 = (" ".join(buf + [w])).strip()
                if _count_tokens(cand2) <= budget:
                    buf.append(w)
                else:
                    if buf:
                        chunks.append(" ".join(buf).strip())
                    buf = [w]
            if buf:
                chunks.append(" ".join(buf).strip())
            current = []

    if current:
        chunks.append(" ".join(current).strip())

    return chunks


def _ensure_loaded():
    if tokenizer is None or model is None:
        raise RuntimeError("Model not loaded yet. Wait for startup to finish.")


def _looks_degenerate(text: str) -> bool:
    t = (text or "").strip()
    if len(t) < 10:
        return True
    tokens = re.findall(r"\w+", t.lower(), flags=re.UNICODE)
    if len(tokens) < 8:
        return False
    unique = len(set(tokens))
    if unique / len(tokens) < 0.45:
        return True
    repeats = 0
    for i in range(1, len(tokens)):
        if tokens[i] == tokens[i - 1]:
            repeats += 1
    if repeats / max(1, len(tokens) - 1) > 0.12:
        return True
    return False


def _similarity(a: str, b: str) -> float:
    ta = set(re.findall(r"\w+", (a or "").lower()))
    tb = set(re.findall(r"\w+", (b or "").lower()))
    if not ta or not tb:
        return 0.0
    return len(ta & tb) / len(ta | tb)


def _strip_prompt_leak(output: str) -> str:
    if not output:
        return output
    out = output.strip()
    out = re.sub(
        r"^(rewrite|simplify) the following academic text.*?\n\n",
        "", out, flags=re.IGNORECASE | re.DOTALL,
    ).strip()
    out = re.sub(r"^return fluent english\.?\s*", "", out, flags=re.IGNORECASE).strip()
    out = re.sub(r"^do not repeat words\.?\s*", "", out, flags=re.IGNORECASE).strip()
    out = re.sub(r"^output only the simplified text\.?\s*", "", out, flags=re.IGNORECASE).strip()
    return out


def _normalize_artifacts(text: str) -> str:
    return text.replace("lrb", "(").replace("rrb", ")")


def _enforce_min_length(original: str, simplified: str) -> str:
    """Ensure simplified text is at least MIN_LENGTH_RATIO of original word count."""
    orig_words = original.split()
    simp_words = simplified.split()
    if not orig_words:
        return simplified
    ratio = len(simp_words) / len(orig_words)
    if ratio < MIN_LENGTH_RATIO:
        # Pad by appending remaining original sentences not already covered
        orig_sentences = re.split(r"(?<=[.!?])\s+", original.strip())
        simp_set = set(re.findall(r"\w+", simplified.lower()))
        extra = []
        for sent in orig_sentences:
            words_in_sent = set(re.findall(r"\w+", sent.lower()))
            overlap = len(words_in_sent & simp_set) / max(1, len(words_in_sent))
            if overlap < 0.5:  # sentence not already in simplified
                extra.append(sent)
                simp_words += sent.split()
                if len(simp_words) / len(orig_words) >= MIN_LENGTH_RATIO:
                    break
        if extra:
            simplified = simplified.rstrip() + " " + " ".join(extra)
    return simplified.strip()


def _simplify_chunk_sync(chunk: str) -> str:
    """Simplify a single text chunk synchronously."""
    _ensure_loaded()
    prefix = _prompt_prefix()
    input_text = prefix + chunk

    inputs = tokenizer(
        input_text,
        return_tensors="pt",
        truncation=True,
        max_length=512,
    ).to(device)

    with generation_lock:
        with torch.no_grad():
            output_ids = model.generate(
                **inputs,
                max_new_tokens=256,
                num_beams=4,
                early_stopping=True,
                no_repeat_ngram_size=3,
            )

    output = tokenizer.decode(output_ids[0], skip_special_tokens=True)
    
    del inputs
    del output_ids
    if device == "cuda":
        torch.cuda.empty_cache()

    output = _strip_prompt_leak(output)
    output = _normalize_artifacts(output)
    output = _clean_text(output)

    if _looks_degenerate(output) or _similarity(chunk, output) > 0.92:
        logger.warning("Output looks degenerate or unchanged; returning original chunk.")
        return _clean_text(chunk)

    return output


async def _simplify_chunk(chunk: str) -> str:
    """Simplify a single text chunk using the loaded model (offloaded to thread pool)."""
    return await asyncio.to_thread(_simplify_chunk_sync, chunk)


async def _simplify_paragraph(paragraph: str) -> str:
    """Simplify one paragraph by splitting into token-safe chunks then reassembling."""
    if not paragraph.strip():
        return paragraph

    chunks = _split_into_chunks(paragraph)
    if not chunks:
        return paragraph

    simplified_chunks = []
    for c in chunks:
        simplified_chunks.append(await _simplify_chunk(c))
        
    simplified = " ".join(c for c in simplified_chunks if c)

    # Enforce minimum length per paragraph
    simplified = _enforce_min_length(paragraph, simplified)
    return simplified


def _extract_paragraphs_from_text(text: str) -> list[str]:
    """Split plain text into paragraphs separated by blank lines."""
    raw_paragraphs = re.split(r"\n{2,}", text.strip())
    paragraphs = []
    for p in raw_paragraphs:
        p = p.strip().replace("\n", " ")
        if p:
            paragraphs.append(p)
    return paragraphs


def _extract_paragraphs_from_pdf(raw: bytes) -> list[str]:
    """Extract paragraphs from a PDF, block by block."""
    doc = fitz.open(stream=raw, filetype="pdf")
    paragraphs = []
    for page in doc:
        blocks = page.get_text("blocks")
        # blocks: (x0, y0, x1, y1, text, block_no, block_type)
        for block in sorted(blocks, key=lambda b: (b[1], b[0])):
            if block[6] != 0:  # skip image blocks
                continue
            text = block[4].replace("\n", " ").strip()
            text = re.sub(r"\s+", " ", text)
            if len(text) > 30:  # skip very short fragments (page numbers, headers)
                paragraphs.append(text)
    doc.close()
    return paragraphs


def _extract_paragraphs_from_docx(raw: bytes) -> list[str]:
    """Extract paragraphs from a DOCX file."""
    doc = docx.Document(io.BytesIO(raw))
    paragraphs = []
    for para in doc.paragraphs:
        text = para.text.strip()
        text = re.sub(r"\s+", " ", text)
        if len(text) > 30:
            paragraphs.append(text)
    return paragraphs


# ---------- PDF page decoration ----------

PAGE_W, PAGE_H = A4
HEADER_H = 1.6 * cm        # height of top accent bar
FOOTER_H = 1.2 * cm
ACCENT   = colors.HexColor("#6C63FF")   # indigo-purple
ACCENT2  = colors.HexColor("#22D3EE")   # cyan
DARK     = colors.HexColor("#1C1C2E")
MID      = colors.HexColor("#4B5563")
LIGHT_BG = colors.HexColor("#F3F4F6")


class _DocCanvas(rl_canvas.Canvas):
    """Canvas subclass that draws the header/footer on every page."""

    def __init__(self, *args, source_name: str = "", **kwargs):
        super().__init__(*args, **kwargs)
        self._source_name = source_name
        self._saved_page_states: list = []

    def showPage(self):
        self._saved_page_states.append(dict(self.__dict__))
        self._startPage()

    def save(self):
        total = len(self._saved_page_states)
        for state in self._saved_page_states:
            self.__dict__.update(state)
            self._draw_page_chrome(self._pageNumber, total)
            rl_canvas.Canvas.showPage(self)
        rl_canvas.Canvas.save(self)

    def _draw_page_chrome(self, page_num: int, total: int):
        self.saveState()

        # ── Top accent gradient band ──
        self.setFillColor(ACCENT)
        self.rect(0, PAGE_H - HEADER_H, PAGE_W, HEADER_H, fill=1, stroke=0)
        # Thin cyan accent line below the purple band
        self.setFillColor(ACCENT2)
        self.rect(0, PAGE_H - HEADER_H - 0.15 * cm, PAGE_W, 0.15 * cm, fill=1, stroke=0)

        # Header text
        self.setFillColor(colors.white)
        self.setFont("Helvetica-Bold", 9)
        self.drawString(2.5 * cm, PAGE_H - HEADER_H + 0.45 * cm, "SIMPLIFIED DOCUMENT")
        self.setFont("Helvetica", 8)
        date_str = datetime.now().strftime("%B %d, %Y")
        self.drawRightString(PAGE_W - 2.5 * cm, PAGE_H - HEADER_H + 0.45 * cm, date_str)

        # ── Bottom footer band ──
        self.setFillColor(DARK)
        self.rect(0, 0, PAGE_W, FOOTER_H, fill=1, stroke=0)
        self.setFillColor(ACCENT2)
        self.rect(0, FOOTER_H, PAGE_W, 0.10 * cm, fill=1, stroke=0)

        # Footer text
        self.setFillColor(colors.white)
        self.setFont("Helvetica", 8)
        self.drawCentredString(PAGE_W / 2, 0.42 * cm, f"Page {page_num} of {total}")
        self.setFont("Helvetica-Oblique", 7)
        self.setFillColor(colors.HexColor("#9CA3AF"))
        self.drawString(2.5 * cm, 0.42 * cm, "Generated by Research Paper Simplifier")
        if self._source_name:
            self.drawRightString(PAGE_W - 2.5 * cm, 0.42 * cm, self._source_name[:40])

        self.restoreState()


def _build_pdf(paragraphs: list[str], source_name: str = "") -> bytes:
    """Build a professional, readable simplified PDF."""
    buffer = io.BytesIO()

    LMARGIN = 2.5 * cm
    RMARGIN = 2.5 * cm
    TMARGIN = HEADER_H + 1.2 * cm   # below the header band
    BMARGIN = FOOTER_H + 0.8 * cm   # above the footer band

    doc = SimpleDocTemplate(
        buffer,
        pagesize=A4,
        leftMargin=LMARGIN,
        rightMargin=RMARGIN,
        topMargin=TMARGIN,
        bottomMargin=BMARGIN,
    )

    # ── Styles ──
    title_style = ParagraphStyle(
        "DocTitle",
        fontName="Helvetica-Bold",
        fontSize=20,
        leading=26,
        textColor=DARK,
        alignment=TA_LEFT,
        spaceAfter=4,
    )
    subtitle_style = ParagraphStyle(
        "DocSubtitle",
        fontName="Helvetica-Oblique",
        fontSize=11,
        leading=15,
        textColor=MID,
        alignment=TA_LEFT,
        spaceAfter=14,
    )
    label_style = ParagraphStyle(
        "ParaLabel",
        fontName="Helvetica-Bold",
        fontSize=7.5,
        leading=10,
        textColor=ACCENT,
        spaceBefore=10,
        spaceAfter=3,
    )
    body_style = ParagraphStyle(
        "Body",
        fontName="Helvetica",
        fontSize=10.5,
        leading=16,
        textColor=DARK,
        alignment=TA_JUSTIFY,
        spaceAfter=6,
        firstLineIndent=0,
    )

    story = []

    # ── Cover / title block ──
    story.append(Paragraph("Simplified Document", title_style))
    story.append(Paragraph(
        f"Plain-language version · {len(paragraphs)} paragraph(s) · "
        f"{datetime.now().strftime('%B %d, %Y')}",
        subtitle_style
    ))
    story.append(HRFlowable(
        width="100%", thickness=2, color=ACCENT, spaceAfter=16, spaceBefore=0
    ))

    # ── Body paragraphs ──
    for idx, para in enumerate(paragraphs, 1):
        para = para.strip()
        if not para:
            continue
        block = [
            Paragraph(f"PARAGRAPH {idx}", label_style),
            Paragraph(para, body_style),
        ]
        # Light separator rule between paragraphs (skip after last)
        if idx < len(paragraphs):
            block.append(HRFlowable(
                width="100%", thickness=0.5,
                color=colors.HexColor("#E5E7EB"),
                spaceBefore=6, spaceAfter=0
            ))
        story.append(KeepTogether(block))

    # Build with custom canvas
    def _make_canvas(*args, **kwargs):
        return _DocCanvas(*args, source_name=source_name, **kwargs)

    doc.build(story, canvasmaker=_make_canvas)
    buffer.seek(0)
    return buffer.read()


async def simplify_paragraphs(paragraphs: list[str]) -> list[str]:
    """Simplify a list of paragraphs preserving structure."""
    results = []
    for p in paragraphs:
        results.append(await _simplify_paragraph(p))
    return results


async def simplify_document(text: str) -> str:
    """Simplify a full plain text document paragraph-by-paragraph."""
    paragraphs = _extract_paragraphs_from_text(text)
    if not paragraphs:
        return ""
    simplified = await simplify_paragraphs(paragraphs)
    return "\n\n".join(simplified)


def _extract_text_from_upload(filename: str, raw: bytes) -> str:
    name = (filename or "").lower()
    if name.endswith(".pdf"):
        paras = _extract_paragraphs_from_pdf(raw)
        return "\n\n".join(paras)
    if name.endswith(".docx"):
        paras = _extract_paragraphs_from_docx(raw)
        return "\n\n".join(paras)
    return raw.decode("utf-8", errors="ignore")


# --- API Endpoints ---

@app.post("/simplify", response_model=SimplifyResponse)
async def simplify(req: SimplifyRequest):
    print(f"📩 /simplify chars={len(req.text or '')}")
    return {"simplified": await simplify_document(req.text)}


@app.post("/simplify-file", response_model=SimplifyResponse)
async def simplify_file(file: UploadFile = File(...)):
    raw = file.file.read()
    print(f"📎 /simplify-file name={file.filename} bytes={len(raw)}")
    text = _extract_text_from_upload(file.filename or "", raw)
    print(f"📎 extracted chars={len(text)}")
    return {"simplified": await simplify_document(text)}


@app.post("/simplify-file-pdf")
async def simplify_file_pdf(file: UploadFile = File(...)):
    """
    Upload a PDF or DOCX file.
    Returns a simplified version as a downloadable PDF,
    maintaining paragraph structure and ≥70% of original length.
    """
    raw = file.file.read()
    name = (file.filename or "").lower()
    print(f"📎 /simplify-file-pdf name={file.filename} bytes={len(raw)}")

    if name.endswith(".pdf"):
        paragraphs = _extract_paragraphs_from_pdf(raw)
    elif name.endswith(".docx"):
        paragraphs = _extract_paragraphs_from_docx(raw)
    else:
        raise HTTPException(status_code=400, detail="Only PDF and DOCX files are supported for this endpoint.")

    if not paragraphs:
        raise HTTPException(status_code=422, detail="No extractable text paragraphs found in document.")

    logger.info(f"Simplifying {len(paragraphs)} paragraphs from {file.filename}")
    simplified_paragraphs = await simplify_paragraphs(paragraphs)

    pdf_bytes = _build_pdf(simplified_paragraphs, source_name=file.filename or "")

    base_name = file.filename.rsplit(".", 1)[0] if file.filename else "document"
    return StreamingResponse(
        io.BytesIO(pdf_bytes),
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="simplified_{base_name}.pdf"'
        },
    )


@app.get('/debug/model')
def debug_model():
    _ensure_loaded()
    return {
        'device': device,
        'model_class': model.__class__.__name__,
        'tokenizer_class': tokenizer.__class__.__name__,
        'vocab_size': getattr(tokenizer, 'vocab_size', None),
        'model_name_or_path': getattr(model.config, '_name_or_path', None),
    }

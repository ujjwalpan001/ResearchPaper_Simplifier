# 📄 Research Paper Simplifier

> **A modern web app for making academic text easy to read.**

![Model Card](https://img.shields.io/badge/model-Flan--T5--Base-blueviolet?style=flat-square)
![HuggingFace](https://img.shields.io/badge/model%20weights-huggingface-green?logo=huggingface&style=flat-square)
![Python](https://img.shields.io/badge/backend-FastAPI-blue?logo=fastapi&style=flat-square)
![Frontend](https://img.shields.io/badge/frontend-React%20%2B%20Vite-61dafb?logo=react&style=flat-square)

---

## ✨ Overview

**Research Paper Simplifier** is a web-based tool that transforms complex academic and research text into clear, easy-to-understand language. Built with a modern React frontend and a FastAPI backend, it leverages a fine-tuned Flan-T5 transformer model for high-quality, length-preserving simplification. Supports both direct text input and PDF uploads.

---

## 🚀 Quick Start

### 1. Clone the Repository
```bash
git clone https://github.com/ujjwalpan001/Text_Simplifier.git
cd Text_Simplifier
```

### 2. Backend Setup
```bash
cd backend
pip install -r requirements.txt
```
- Place your fine-tuned model in `flan-t5-wikilarge-final/` or download from [Hugging Face](https://huggingface.co/ujjawal001/ResearchPaper_Simplifier)
- Start the backend:
```bash
uvicorn main:app --reload
```

### 3. Frontend Setup
```bash
cd ../frontend
npm install
npm run dev
```

---

## 🖥️ Features

- 🌟 **Paragraph-wise Simplification**: Preserves structure, not just summary.
- 📄 **PDF Upload**: Drag & drop research papers for instant simplification.
- 📝 **Text Input**: Paste or type academic text.
- 🎨 **Modern UI**: Responsive, animated, and dark-themed.
- ⚡ **FastAPI + React**: Lightning-fast backend and frontend.
- 🖥️ **CUDA/CPU Support**: Uses GPU if available.

---

## 🗂️ Project Structure

```
Text_Simplifier/
├── backend/
│   ├── main.py                # FastAPI backend
│   ├── requirements.txt       # Python dependencies
│   └── flan-t5-wikilarge-final/ # Model files
├── frontend/
│   ├── src/
│   │   ├── App.tsx           # Main React app
│   │   ├── components/       # UI components
│   │   └── styles.css        # Styling
│   ├── public/
│   ├── package.json
│   └── vite.config.ts
└── README.md
```

---

## ⚙️ Backend Details

- **Framework**: FastAPI
- **Model**: Flan-T5 fine-tuned on WikiLarge
- **PDF Support**: PyMuPDF for PDF text extraction
- **API Endpoints**:
    - `/simplify` — Simplifies plain text
    - `/simplify-file` — Simplifies uploaded PDF files
    - `/health` — Health check
- **Chunking & Preprocessing**: Handles long documents by splitting into passages, extractive summarization, and dynamic prompt engineering.

---

## 💻 Frontend Details

- **Framework**: React (Vite, TypeScript)
- **UI**: Responsive, animated, and dark-themed
- **Features**:
    - Text input and output
    - PDF upload
    - Loading and error states
    - Modern, accessible design

---

## 🤗 Model Details & Training

- **Base Model**: [google/flan-t5-base](https://huggingface.co/google/flan-t5-base)
- **Fine-tuned Dataset**: [WikiLarge](https://huggingface.co/datasets/bogdancazan/wikilarge-text-simplification)
- **Fine-tuning**: 5 epochs on WikiLarge (complex/simple Wikipedia pairs), NVIDIA 6GB GPU, Hugging Face `transformers`.
- **Model Weights**: [ResearchPaper_Simplifier on Hugging Face](https://huggingface.co/ujjawal001/ResearchPaper_Simplifier)

---

## 📊 Best Model Evaluation

| Metric   | Value  |
|----------|--------|
| ROUGE-1  | 0.6380 |
| ROUGE-2  | 0.4824 |
| ROUGE-L  | 0.6016 |
| BLEU     | 42.30  |
| Train Loss | 2.3785 |
| Val Loss   | 2.3853 |

> **Interpretation:** The model achieves strong simplification, rewriting complex academic sentences while preserving meaning and structure.

---

## 📝 Model Usage Example (Python)

```python
import torch
from transformers import AutoTokenizer, AutoModelForSeq2SeqLM

# Load model
MODEL_PATH = "./flan-t5-wikilarge-final"
tokenizer  = AutoTokenizer.from_pretrained(MODEL_PATH)
model      = AutoModelForSeq2SeqLM.from_pretrained(MODEL_PATH, torch_dtype=torch.float32)
model.eval()

def simplify(text):
    inputs = tokenizer(
        "simplify: " + text,
        return_tensors="pt",
        truncation=True,
        max_length=512,
    )
    output = model.generate(
        input_ids            = inputs["input_ids"],
        attention_mask       = inputs["attention_mask"],
        max_new_tokens       = int(len(text.split()) * 0.85),
        min_new_tokens       = int(len(text.split()) * 0.70),
        num_beams            = 4,
        repetition_penalty   = 2.5,
        no_repeat_ngram_size = 3,
        early_stopping       = True,
    )
    return tokenizer.decode(output[0], skip_special_tokens=True)

# Example
text   = "The mitochondria is a double membrane bound organelle found in most eukaryotic organisms that generates adenosine triphosphate."
result = simplify(text)
print(f"Input    : {text}")
print(f"Simplified: {result}")
```

---

## ⚙️ Training Details

| Setting      | Value                                   |
|--------------|-----------------------------------------|
| Base Model   | google/flan-t5-base                     |
| Dataset      | bogdancazan/wikilarge-text-simplification |
| Epochs       | 5 (best at Epoch 1)                     |
| Learning Rate| 5e-4                                    |
| Batch Size   | 8 (effective 32 with grad accum)        |
| Precision    | float32                                 |
| GPU          | NVIDIA 6GB                              |

---

## 📦 Requirements

```
torch>=2.0
transformers>=4.30
datasets
evaluate
sacrebleu
rouge_score
sentencepiece
accelerate
fastapi
uvicorn
pydantic
python-multipart
pymupdf
sumy
nltk
```

---

## 📝 Notes

- Task prefix `simplify:` is required for all model inputs
- Output is approximately 15-25% shorter than input
- Model works best on single sentences
- Trained on Wikipedia text — works best on factual/academic sentences
- For best results, use the web UI for research papers and PDFs

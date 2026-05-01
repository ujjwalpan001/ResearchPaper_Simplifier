# 📄 Research Paper Simplifier

A web-based system for simplifying complex research papers and academic text into easier-to-understand language using a fine-tuned Flan-T5 transformer model. The system supports both direct text input and PDF uploads, and is built with a FastAPI backend and a modern React frontend.

---

## 🚀 Quick Start

### 1. Clone the Repository
```bash
git clone https://github.com/ujjwalpan001/Text_Simplifier.git
cd Text_Simplifier
```

### 2. Backend Setup

#### a. Install Python Requirements
```bash
cd backend
pip install -r requirements.txt
```

#### b. Model Placement
Place your fine-tuned model in the `flan-t5-wikilarge-final/` directory (already included in this repo structure).

#### c. Run the Backend Server
```bash
uvicorn main:app --reload
```

### 3. Frontend Setup

#### a. Install Node.js Requirements
```bash
cd ../frontend
npm install
```

#### b. Start the Frontend
```bash
npm run dev
```

---

## 🖥️ Features

- **Text Simplification**: Paste or type text and get a simplified version.
- **PDF Upload**: Upload research papers in PDF format for automatic text extraction and simplification.
- **Length-Preserving**: Attempts to preserve the structure and length of the input, not just summarize.
- **Modern UI**: Built with React, Vite, and TypeScript for a fast and responsive experience.
- **CUDA/CPU Support**: Automatically uses GPU if available, otherwise falls back to CPU.

---

## 🗂️ Project Structure

```
Text_Simplifier/
├── backend/
│   ├── main.py                # FastAPI backend
│   ├── requirements.txt       # Python dependencies
│   └── flan-t5-wikilarge-final/ # Model files
│       ├── config.json
│       ├── model.safetensors
│       ├── tokenizer.json
│       └── tokenizer_config.json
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
- **Features**:
    - Text input and output
    - PDF upload
    - Loading and error states
    - Responsive, modern UI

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

## 📊 Model Performance

The model was trained for 5 epochs, with the best performance observed around epoch 1, showing a good balance between generalization and fitting.

### Evaluation Metrics (Epoch-by-Epoch)

| Epoch | Training Loss | Validation Loss | ROUGE-1 | ROUGE-2 | ROUGE-L | BLEU    |
|-------|---------------|-----------------|---------|---------|---------|---------|
| 0     | 2.5404        | 2.4314          | 0.6331  | 0.4764  | 0.5969  | 41.94   |
| 1     | 2.3785        | 2.3853          | 0.6380  | 0.4824  | 0.6016  | 42.30   |
| 2     | 2.3075        | 2.3586          | 0.6339  | 0.4784  | 0.5980  | 41.22   |
| 4     | 2.2078        | 2.3491          | 0.6350  | 0.4805  | 0.5997  | 41.31   |

### Final Training Metrics

After 5 epochs, the final training metrics were as follows:

- **Epoch**: 4.9997
- **Training Loss**: 2.3783
- **Training Runtime**: 6h 50m 43.34s
- **Training Samples per Second**: 27.179
- **Total FLOPs**: 74499755GF

---

## ⚙️ Training Details

| Setting      | Value                                   |
|--------------|-----------------------------------------|
| Base Model   | google/flan-t5-base                     |
| Dataset      | bogdancazan/wikilarge-text-simplification |
| Epochs       | 5 (best at Epoch 3)                     |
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

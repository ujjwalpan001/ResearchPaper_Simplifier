import { motion } from 'framer-motion'

const cardVariants = {
  hidden: { opacity: 0, y: 22 },
  visible: (i: number) => ({
    opacity: 1, y: 0,
    transition: { duration: 0.45, ease: 'easeOut' as const, delay: i * 0.08 },
  }),
}

export default function About() {
  const cards = [
    {
      title: '🤖 Model',
      items: [
        { label: 'Base', value: 'google/flan-t5-base' },
        { label: 'Task', value: 'Academic text simplification' },
        { label: 'Decoding', value: 'Beam search (num_beams=4)' },
        { label: 'Repetition', value: 'Penalty = 2.0, no_repeat_ngram=3' },
      ],
    },
    {
      title: '📚 Dataset',
      items: [
        { label: 'Primary', value: 'WikiLarge (alignment corpus)' },
        { label: 'Size', value: '296,402 sentence pairs' },
        { label: 'Split', value: '80/10/10 train/dev/test' },
        { label: 'Type', value: 'Complex → Simple mappings' },
      ],
    },
    {
      title: '📈 Metrics',
      items: [
        { label: 'SARI', value: 'Add simplicity measure' },
        { label: 'BLEU', value: 'Fluency + adequacy' },
        { label: 'FKGL', value: 'Flesch-Kincaid Grade Level' },
        { label: 'BERTScore', value: 'Semantic similarity' },
      ],
    },
    {
      title: '⚙️ Pipeline',
      items: [
        { label: 'Input', value: 'PDF / DOCX / TXT / plain text' },
        { label: 'Chunking', value: 'Paragraph-wise → no truncation' },
        { label: 'Output', value: 'Formatted PDF (≥70% content)' },
        { label: 'Backend', value: 'FastAPI + PyMuPDF + python-docx' },
      ],
    },
  ]

  return (
    <motion.div
      className="about"
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5 }}
    >
      <div className="aboutHero">
        <h1>About the Model</h1>
        <p>
          This system fine-tunes <strong>Google Flan-T5</strong> on the WikiLarge corpus to perform
          academic text simplification. Documents are processed paragraph-by-paragraph so long research
          papers are simplified without truncation. The final output is a clean, downloadable PDF
          preserving ≥70% of the original content length.
        </p>

        <div className="statRow">
          {[
            { num: '296K', label: 'Training Pairs' },
            { num: 'Flan-T5', label: 'Base Model' },
            { num: '≥70%', label: 'Content Retained' },
            { num: 'PDF+DOCX', label: 'Formats Supported' },
          ].map((s, i) => (
            <motion.div
              key={s.label}
              className="stat"
              initial={{ opacity: 0, scale: 0.88 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ delay: 0.12 + i * 0.07, duration: 0.4, ease: 'easeOut' as const }}
            >
              <div className="statNum">{s.num}</div>
              <div className="statLabel">{s.label}</div>
            </motion.div>
          ))}
        </div>
      </div>

      <div className="cards">
        {cards.map((card, i) => (
          <motion.article
            key={card.title}
            className="card"
            variants={cardVariants}
            initial="hidden"
            animate="visible"
            custom={i}
            whileHover={{ y: -5 }}
          >
            <h3>{card.title}</h3>
            <ul>
              {card.items.map(({ label, value }) => (
                <li key={label}>
                  <b>{label}:</b> {value}
                </li>
              ))}
            </ul>
          </motion.article>
        ))}
      </div>
    </motion.div>
  )
}

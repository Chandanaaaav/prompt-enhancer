# Training Prompt Enhancer on User Usage Data

Your extensions learn in **two ways**:

## 1. Automatic Local Self-Learning (No GPU needed)
- Every time a user clicks **👍 Good** (in Chrome's toast, Chrome Studio, or VS Code/Antigravity Studio) or edits an enhanced prompt and clicks **💾 Save Edit**, it is saved locally.
- Up to 2 recent user-approved examples for the active modality are automatically included in future enhancement prompts (`selectFewShotExamples` in `training_data.js`), improving output style immediately at `$0`.

## 2. Export User Data & Fine-Tune Your Own Qwen Model
1. In **Chrome Studio** or **VS Code / Antigravity Studio**, click:
   - **Export SFT (.jsonl)** → downloads `prompt-enhancer-sft.jsonl` (`messages` chat format)
   - **Export DPO (.jsonl)** → downloads `prompt-enhancer-dpo.jsonl` (`chosen` vs `rejected` pairs from user edits)
   - Users can also click **Contribute Example** in Chrome Studio to share an individual approved example to your GitHub repo's Issues.
2. Clean & split collected `.jsonl` files:
   ```bash
   python training/prepare_dataset.py prompt-enhancer-sft.jsonl --out-dir training/prepared
   ```
3. Fine-tune `Qwen2.5-3B-Instruct` with QLoRA (free on Google Colab T4 or local GPU):
   ```bash
   python training/train_qwen_lora.py --data training/prepared/train_sft.jsonl --output qwen-prompt-enhancer-lora
   ```
4. Package into Ollama using `training/Modelfile.example`:
   ```bash
   ollama create prompt-enhancer-qwen -f training/Modelfile.example
   ```
   Then set **Model** to `prompt-enhancer-qwen` in Chrome / VS Code / Antigravity / Desktop!

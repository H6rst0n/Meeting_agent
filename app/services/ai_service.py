import json
import httpx
from typing import Dict, Any, List, Optional
from app.config import AppSettings, load_settings
from app.services.storage import QASuggestion

LANGUAGE_NAMES = {
    "zh-TW": "繁體中文 (Traditional Chinese)",
    "zh-CN": "簡體中文 (Simplified Chinese)",
    "en": "English",
    "en-US": "English",
    "ja": "日本語 (Japanese)",
    "ja-JP": "日本語 (Japanese)"
}

class AIService:
    @classmethod
    async def _call_llm(cls, prompt: str, system_prompt: str = "", settings: Optional[AppSettings] = None) -> str:
        if not settings:
            settings = load_settings()
            
        provider = settings.default_provider.lower()
        
        # Auto-fallback to whatever key exists if default provider key is missing
        if provider == "gemini" and not settings.gemini_api_key:
            if settings.openai_api_key:
                provider = "openai"
            elif settings.groq_api_key:
                provider = "groq"
        elif provider == "openai" and not settings.openai_api_key:
            if settings.gemini_api_key:
                provider = "gemini"
            elif settings.groq_api_key:
                provider = "groq"

        # Dispatch
        try:
            if provider == "gemini" and settings.gemini_api_key:
                return await cls._call_gemini(prompt, system_prompt, settings)
            elif provider == "openai" and settings.openai_api_key:
                return await cls._call_openai(prompt, system_prompt, settings)
            elif provider == "groq" and settings.groq_api_key:
                return await cls._call_groq(prompt, system_prompt, settings)
            else:
                return cls._mock_response(prompt)
        except Exception as e:
            print(f"AI Service Call Error ({provider}): {e}")
            raise RuntimeError(f"AI 呼叫失敗 ({provider}): {str(e)}")

    @classmethod
    async def _call_gemini(cls, prompt: str, system_prompt: str, settings: AppSettings) -> str:
        model = settings.gemini_model or "gemini-1.5-flash"
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={settings.gemini_api_key}"
        
        contents = []
        if system_prompt:
            contents.append({"role": "user", "parts": [{"text": f"[System Context]\n{system_prompt}\n\nPlease keep this context in mind."}]})
            contents.append({"role": "model", "parts": [{"text": "Understood. I will strictly adhere to these instructions."}]})
            
        contents.append({"role": "user", "parts": [{"text": prompt}]})
        
        payload = {
            "contents": contents,
            "generationConfig": {
                "temperature": 0.3,
                "maxOutputTokens": 4096
            }
        }
        
        async with httpx.AsyncClient(timeout=60.0) as client:
            res = await client.post(url, json=payload)
            if res.status_code != 200:
                raise ValueError(f"Gemini API Error {res.status_code}: {res.text}")
            data = res.json()
            candidates = data.get("candidates", [])
            if not candidates:
                raise ValueError(f"Gemini 返回無效候選內容: {data}")
            parts = candidates[0].get("content", {}).get("parts", [])
            return "".join([p.get("text", "") for p in parts]).strip()

    @classmethod
    async def _call_openai(cls, prompt: str, system_prompt: str, settings: AppSettings) -> str:
        model = settings.openai_model or "gpt-4o-mini"
        url = "https://api.openai.com/v1/chat/completions"
        headers = {
            "Authorization": f"Bearer {settings.openai_api_key}",
            "Content-Type": "application/json"
        }
        messages = []
        if system_prompt:
            messages.append({"role": "system", "content": system_prompt})
        messages.append({"role": "user", "content": prompt})
        
        payload = {
            "model": model,
            "messages": messages,
            "temperature": 0.3
        }
        
        async with httpx.AsyncClient(timeout=60.0) as client:
            res = await client.post(url, headers=headers, json=payload)
            if res.status_code != 200:
                raise ValueError(f"OpenAI API Error {res.status_code}: {res.text}")
            data = res.json()
            return data["choices"][0]["message"]["content"].strip()

    @classmethod
    async def _call_groq(cls, prompt: str, system_prompt: str, settings: AppSettings) -> str:
        candidates = [
            settings.groq_model or "openai/gpt-oss-120b",
            "openai/gpt-oss-120b",
            "openai/gpt-oss-20b",
            "qwen/qwen3.8-27b",
            "llama-3.3-70b-versatile",
            "llama-3.1-8b-instant"
        ]
        url = "https://api.groq.com/openai/v1/chat/completions"
        headers = {
            "Authorization": f"Bearer {settings.groq_api_key}",
            "Content-Type": "application/json"
        }
        messages = []
        if system_prompt:
            messages.append({"role": "system", "content": system_prompt})
        messages.append({"role": "user", "content": prompt})
        
        last_err = None
        async with httpx.AsyncClient(timeout=60.0) as client:
            for model in dict.fromkeys(candidates):
                payload = {
                    "model": model,
                    "messages": messages,
                    "temperature": 0.3
                }
                res = await client.post(url, headers=headers, json=payload)
                if res.status_code == 200:
                    data = res.json()
                    return data["choices"][0]["message"]["content"].strip()
                last_err = f"Groq API Error ({model}) {res.status_code}: {res.text}"
                if res.status_code not in (404, 400):
                    break
        raise ValueError(last_err or "Groq API call failed")

    @classmethod
    def _mock_response(cls, prompt: str) -> str:
        if "QA" in prompt or "提問" in prompt:
            return json.dumps([
                {
                    "category": "技術深探",
                    "question": "在剛才分享的模型架構中，面對高延遲或網路不穩的邊緣環境時，推論效率與準確度會如何取捨？",
                    "target_lang_question": "How does the proposed architecture balance inference latency and accuracy in unstable edge environments?",
                    "context": "針對演講中提及的系統架構與效能做進一步延伸"
                },
                {
                    "category": "邊界挑戰",
                    "question": "該解決方案目前在跨語言或罕見名詞上的錯誤率大約是多少？未來是否有主動學習校正的機制？",
                    "target_lang_question": "What is the error rate for domain-specific terminology across languages, and is there an active learning pipeline planned?",
                    "context": "探討在多語系環境下的限制與改善方向"
                },
                {
                    "category": "未來激盪",
                    "question": "如果將這套成果與即時多模態（語音+視訊）整合，您認為最先落地的商業場景會是哪一個領域？",
                    "target_lang_question": "If integrated with multimodal inputs, which commercial vertical do you envision adopting this first?",
                    "context": "刺激講者針對商業落地與未來趨勢發表看法"
                }
            ], ensure_ascii=False)
        else:
            return """### 📌 會議核心主旨
本場會議主要探討研討會/線上會議的即時記錄與 AI 協同分析機制，旨在提供低延遲逐字稿、結構化摘要與講者互動提問建議。

### 🔑 關鍵重點與論點
1. **即時性與多語系支援**：強調即時語音轉文字在中文、英文及日文的即時轉錄表現。
2. **會後與實時摘要架構**：透過串流滾動摘要與結案式重點整理，協助與會者快速抓住演講核心。
3. **講者互動發想模組**：自動分析會議內容，為聽眾產生技術深探、挑戰性反思與未來跨領域之提問清單。

### 📋 行動項目與後續建議
- [ ] 驗證手機端麥克風於瀏覽器之收音與休眠防鎖定機制。
- [ ] 設定目標 LLM API Key (Gemini / OpenAI / Groq) 以啟用全功能 AI 生成。
- [ ] 於真實研討會或線上會議進行 15 分鐘以上壓力測試。"""

    @classmethod
    async def generate_summary(cls, transcript_text: str, output_lang: str = "zh-TW", is_live: bool = False, settings: Optional[AppSettings] = None) -> str:
        lang_name = LANGUAGE_NAMES.get(output_lang, output_lang)
        
        if is_live:
            system_prompt = f"You are an expert real-time conference scribe. Produce a concise, high-tempo rolling summary of the ongoing speech in {lang_name}."
            prompt = f"""請根據以下進行中的會議逐字稿片段，為聽眾提供【即時快速重點整理】。
目標語言：{lang_name}
要求：
- 條列 3~5 點當前正在討論的核心觀點或進展。
- 使用精簡、有力的語氣。
- 若有具體數據、專有名詞或講者強調的論點，請務必標註。

逐字稿內容：
\"\"\"
{transcript_text}
\"\"\"
"""
        else:
            system_prompt = f"You are a professional executive meeting secretary and research analyst. Provide a comprehensive, well-structured meeting debrief in {lang_name}."
            prompt = f"""請詳細分析以下會議逐字稿，撰寫一份高質量的會議紀要與重點摘要。
輸出語言必須為：{lang_name}

請使用清晰的 Markdown 格式輸出，結構包含：
1. **📌 會議核心主旨 (Core Purpose & Overview)**：用 2-3 句話精準概括本場會議/演講的主題、背景與總體目標。
2. **🔑 關鍵重點與深入論點 (Key Discussion Points & Insights)**：
   - 分點列出主要討論板塊。
   - 每個要點包含講者觀點、提出之論據或技術細節。
3. **📋 結論與行動項目 (Action Items & Key Takeaways)**：
   - 具體決策或下一步事項。
   - 針對聽眾或團隊的啟示。
4. **⏱️ 主題時序回顧 (Topic Highlights)**：梳理演講或討論的先後脈絡。

逐字稿全文：
\"\"\"
{transcript_text}
\"\"\"
"""
        return await cls._call_llm(prompt, system_prompt, settings)

    @classmethod
    async def generate_qa_suggestions(cls, transcript_text: str, output_lang: str = "zh-TW", source_lang: str = "zh-TW", settings: Optional[AppSettings] = None) -> List[QASuggestion]:
        lang_name = LANGUAGE_NAMES.get(output_lang, output_lang)
        source_lang_name = LANGUAGE_NAMES.get(source_lang, source_lang)
        
        system_prompt = (
            f"You are a sharp, intellectual conference moderator and brainstorming partner. "
            f"Your job is to generate thoughtful, professional, and inspiring questions that an attendee can ask the speaker. "
            f"Output must be a valid JSON array matching the specified schema."
        )
        
        prompt = f"""根據以下會議或演講逐字稿內容，設想你是台下的重要聽眾或專業研究員。
請為使用者量身打造 4~6 個【極具水準、能激發深度思考與腦力激盪】的現場發問問題。

目標：
1. 【技術深探 (Deep Dive)】：深入演講中提及的演算法、方法論、技術實現細節或數據來源。
2. 【邊界挑戰 (Critical/Edge Cases)】：禮貌但一針見血地詢問極端條件、成本、安全性、失敗情境或與既有競品/方法之比較。
3. 【未來激盪 (Future Synergies)】：探討該技術/成果在其他領域、未來發展趨勢或商業應用上的合作潛力。
4. 【白話釐清 (Clarification/Summary)】：針對可能較為艱澀的觀點做重點確認，適合會議尾聲總結。

語言要求：
- 主要問題語言（question）：{lang_name}
- 講者原發言語言：{source_lang_name}
- 如果講者發言語言為外語（如英文或日文），請在 `target_lang_question` 欄位提供翻譯成講者語言的提問版本（若講者就是中文，則可相同或提供英文備用版本）。

請嚴格僅輸出 JSON Array，不要加任何額外 Markdown 註解或 ```json 包裹標籤：
[
  {{
    "category": "技術深探",
    "question": "提問內容...",
    "target_lang_question": "Translated question for speaker...",
    "context": "此問題的發想背景或對應演講哪一部分..."
  }}
]

逐字稿內容：
\"\"\"
{transcript_text}
\"\"\"
"""
        raw_result = await cls._call_llm(prompt, system_prompt, settings)
        
        # Clean up JSON formatting
        cleaned = raw_result.strip()
        if cleaned.startswith("```json"):
            cleaned = cleaned[7:]
        if cleaned.startswith("```"):
            cleaned = cleaned[3:]
        if cleaned.endswith("```"):
            cleaned = cleaned[:-3]
        cleaned = cleaned.strip()
        
        try:
            items = json.loads(cleaned)
            suggestions = []
            for item in items:
                suggestions.append(QASuggestion(
                    category=item.get("category", "深入探討"),
                    question=item.get("question", ""),
                    target_lang_question=item.get("target_lang_question"),
                    context=item.get("context")
                ))
            return suggestions
        except Exception as e:
            print(f"Failed to parse Q&A JSON: {e}, raw: {raw_result}")
            # Fallback to parsing line by line or returning mock
            return [
                QASuggestion(
                    category="重點探討",
                    question="針對您剛才提到的核心觀點，在實際落地時最常遇到的瓶頸是什麼？",
                    target_lang_question="Regarding the core point mentioned, what is the most common bottleneck in real-world deployment?",
                    context="延伸演講主要結論"
                )
            ]

    @classmethod
    async def chat_with_meeting(cls, query: str, transcript_text: str, history: List[Dict[str, str]], output_lang: str = "zh-TW", settings: Optional[AppSettings] = None) -> str:
        lang_name = LANGUAGE_NAMES.get(output_lang, output_lang)
        system_prompt = (
            f"You are an intelligent, helpful meeting copilot. "
            f"You have access to the complete meeting transcript so far. "
            f"Answer user queries concisely, accurately, and politely in {lang_name} based on the transcript."
        )
        
        history_formatted = ""
        for h in history[-5:]:
            role = "使用者" if h.get("role") == "user" else "AI 助手"
            history_formatted += f"{role}: {h.get('content', '')}\n"
            
        prompt = f"""以下是當前會議的逐字稿全文：
\"\"\"
{transcript_text}
\"\"\"

對話歷史：
{history_formatted}

使用者最新提問：
{query}

請根據會議內容與對話脈絡回答。若逐字稿未提及，請如實告知並提供合理的專業推論與建議。請使用 {lang_name} 回答。
"""
        return await cls._call_llm(prompt, system_prompt, settings)

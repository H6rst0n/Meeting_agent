import base64
import httpx
from typing import Optional
from app.config import AppSettings, load_settings

class STTService:
    @classmethod
    async def transcribe_audio_chunk(cls, audio_bytes: bytes, filename: str = "chunk.webm", language: str = "zh", settings: Optional[AppSettings] = None) -> str:
        """
        Transcribes an audio chunk using Whisper API (Groq or OpenAI) or Gemini Multimodal.
        """
        if not settings:
            settings = load_settings()

        # Try Groq Whisper first (ultra fast) if key is available
        if settings.groq_api_key:
            return await cls._transcribe_with_groq(audio_bytes, filename, language, settings)
        
        # Try OpenAI Whisper
        if settings.openai_api_key:
            return await cls._transcribe_with_openai(audio_bytes, filename, language, settings)
            
        # Try Gemini Audio
        if settings.gemini_api_key:
            return await cls._transcribe_with_gemini(audio_bytes, filename, language, settings)

        return ""

    @classmethod
    async def _transcribe_with_groq(cls, audio_bytes: bytes, filename: str, language: str, settings: AppSettings) -> str:
        url = "https://api.groq.com/openai/v1/audio/transcriptions"
        headers = {"Authorization": f"Bearer {settings.groq_api_key}"}
        
        # map language code
        lang_code = "zh" if "zh" in language.lower() else ("ja" if "ja" in language.lower() else "en")
        
        files = {
            "file": (filename, audio_bytes, "audio/webm"),
            "model": (None, "whisper-large-v3"),
            "language": (None, lang_code),
            "response_format": (None, "text")
        }
        
        async with httpx.AsyncClient(timeout=30.0) as client:
            res = await client.post(url, headers=headers, files=files)
            if res.status_code == 200:
                return res.text.strip()
            print(f"Groq Whisper Error {res.status_code}: {res.text}")
            return ""

    @classmethod
    async def _transcribe_with_openai(cls, audio_bytes: bytes, filename: str, language: str, settings: AppSettings) -> str:
        url = "https://api.openai.com/v1/audio/transcriptions"
        headers = {"Authorization": f"Bearer {settings.openai_api_key}"}
        
        lang_code = "zh" if "zh" in language.lower() else ("ja" if "ja" in language.lower() else "en")
        
        files = {
            "file": (filename, audio_bytes, "audio/webm"),
            "model": (None, "whisper-1"),
            "language": (None, lang_code),
            "response_format": (None, "text")
        }
        
        async with httpx.AsyncClient(timeout=30.0) as client:
            res = await client.post(url, headers=headers, files=files)
            if res.status_code == 200:
                return res.text.strip()
            print(f"OpenAI Whisper Error {res.status_code}: {res.text}")
            return ""

    @classmethod
    async def _transcribe_with_gemini(cls, audio_bytes: bytes, filename: str, language: str, settings: AppSettings) -> str:
        model = settings.gemini_model or "gemini-2.5-flash"
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={settings.gemini_api_key}"
        
        mime_type = "audio/webm"
        if filename.endswith(".wav"):
            mime_type = "audio/wav"
        elif filename.endswith(".mp3"):
            mime_type = "audio/mp3"
        elif filename.endswith(".mp4") or filename.endswith(".m4a"):
            mime_type = "audio/mp4"

        b64_audio = base64.b64encode(audio_bytes).decode("utf-8")
        
        prompt = f"Please transcribe this audio accurately word for word. Target language: {language}. Return ONLY the transcribed text with no explanations."
        payload = {
            "contents": [{
                "parts": [
                    {"text": prompt},
                    {"inlineData": {"mimeType": mime_type, "data": b64_audio}}
                ]
            }],
            "generationConfig": {"temperature": 0.0}
        }
        
        async with httpx.AsyncClient(timeout=45.0) as client:
            res = await client.post(url, json=payload)
            if res.status_code == 200:
                data = res.json()
                parts = data.get("candidates", [{}])[0].get("content", {}).get("parts", [])
                return "".join([p.get("text", "") for p in parts]).strip()
            print(f"Gemini Audio Transcribe Error {res.status_code}: {res.text}")
            return ""

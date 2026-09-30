import os
from pathlib import Path
from pydantic import BaseModel
from typing import Optional
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")

DATA_DIR = BASE_DIR / "data"
SESSIONS_DIR = DATA_DIR / "sessions"
RECORDINGS_DIR = DATA_DIR / "recordings"
SETTINGS_FILE = DATA_DIR / "settings.json"

SESSIONS_DIR.mkdir(parents=True, exist_ok=True)
RECORDINGS_DIR.mkdir(parents=True, exist_ok=True)

class AppSettings(BaseModel):
    # AI Providers
    default_provider: str = "gemini"  # "gemini", "openai", "groq", or "mock"
    gemini_api_key: Optional[str] = None
    openai_api_key: Optional[str] = None
    groq_api_key: Optional[str] = None
    
    # Models
    gemini_model: str = "gemini-1.5-flash"
    openai_model: str = "gpt-4o-mini"
    groq_model: str = "llama-3.3-70b-versatile"
    
    # Default language preferences
    speech_language: str = "zh-TW"       # "zh-TW", "en-US", "ja-JP"
    output_language: str = "zh-TW"       # "zh-TW", "en", "ja"
    
    # Transcription settings
    stt_provider: str = "web_speech"     # "web_speech", "gemini", "whisper"
    auto_summarize_interval_mins: int = 5 # 0 for disabled

def load_settings() -> AppSettings:
    import json
    settings = AppSettings()
    
    # Check env variables first
    settings.gemini_api_key = os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_API_KEY")
    settings.openai_api_key = os.getenv("OPENAI_API_KEY")
    settings.groq_api_key = os.getenv("GROQ_API_KEY")
    
    if os.getenv("DEFAULT_PROVIDER"):
        settings.default_provider = os.getenv("DEFAULT_PROVIDER")
        
    # Check if saved settings exist
    if SETTINGS_FILE.exists():
        try:
            with open(SETTINGS_FILE, "r", encoding="utf-8") as f:
                saved = json.load(f)
                for k, v in saved.items():
                    if hasattr(settings, k) and v is not None:
                        # Don't overwrite with empty string if env has value
                        if isinstance(v, str) and not v and getattr(settings, k):
                            continue
                        setattr(settings, k, v)
        except Exception as e:
            print(f"Warning: Failed to load settings from {SETTINGS_FILE}: {e}")
            
    return settings

def save_settings(new_settings: AppSettings):
    import json
    try:
        with open(SETTINGS_FILE, "w", encoding="utf-8") as f:
            json.dump(new_settings.model_dump(), f, ensure_ascii=False, indent=2)
    except Exception as e:
        print(f"Error saving settings: {e}")

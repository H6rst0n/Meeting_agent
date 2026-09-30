import json
import time
from datetime import datetime
from pathlib import Path
from typing import List, Optional, Dict, Any
from pydantic import BaseModel, Field

from app.config import SESSIONS_DIR, RECORDINGS_DIR

class TranscriptSegment(BaseModel):
    timestamp: str = "" # e.g. "00:01:23"
    speaker: str = "講者"
    text: str = ""
    is_final: bool = True

class QASuggestion(BaseModel):
    category: str  # "技術深入", "批判挑戰", "應用前景", "白話釐清"
    question: str
    target_lang_question: Optional[str] = None  # translated question for foreign speaker
    context: Optional[str] = None  # why this question is relevant

class ChatMessage(BaseModel):
    role: str  # "user" or "assistant"
    content: str
    timestamp: str

class MeetingSession(BaseModel):
    id: str
    title: str = "未命名會議紀錄"
    created_at: str = Field(default_factory=lambda: datetime.now().isoformat())
    updated_at: str = Field(default_factory=lambda: datetime.now().isoformat())
    duration_seconds: int = 0
    source_language: str = "zh-TW"
    output_language: str = "zh-TW"
    transcripts: List[TranscriptSegment] = Field(default_factory=list)
    live_summary: str = ""
    final_summary: str = ""
    qa_suggestions: List[QASuggestion] = Field(default_factory=list)
    chat_history: List[ChatMessage] = Field(default_factory=list)
    audio_filename: Optional[str] = None

class StorageService:
    @staticmethod
    def get_session_file(session_id: str) -> Path:
        return SESSIONS_DIR / f"{session_id}.json"

    @classmethod
    def save_session(cls, session: MeetingSession) -> MeetingSession:
        session.updated_at = datetime.now().isoformat()
        filepath = cls.get_session_file(session.id)
        with open(filepath, "w", encoding="utf-8") as f:
            json.dump(session.model_dump(), f, ensure_ascii=False, indent=2)
        return session

    @classmethod
    def get_session(cls, session_id: str) -> Optional[MeetingSession]:
        filepath = cls.get_session_file(session_id)
        if not filepath.exists():
            return None
        try:
            with open(filepath, "r", encoding="utf-8") as f:
                data = json.load(f)
                return MeetingSession(**data)
        except Exception as e:
            print(f"Error loading session {session_id}: {e}")
            return None

    @classmethod
    def list_sessions(cls) -> List[Dict[str, Any]]:
        sessions = []
        for file in SESSIONS_DIR.glob("*.json"):
            try:
                with open(file, "r", encoding="utf-8") as f:
                    data = json.load(f)
                    sessions.append({
                        "id": data.get("id"),
                        "title": data.get("title", "未命名會議"),
                        "created_at": data.get("created_at"),
                        "duration_seconds": data.get("duration_seconds", 0),
                        "segments_count": len(data.get("transcripts", [])),
                        "has_summary": bool(data.get("final_summary") or data.get("live_summary")),
                        "has_qa": bool(data.get("qa_suggestions")),
                        "audio_filename": data.get("audio_filename")
                    })
            except Exception as e:
                print(f"Error reading session file {file}: {e}")
                
        # Sort descending by creation date
        sessions.sort(key=lambda s: s.get("created_at", ""), reverse=True)
        return sessions

    @classmethod
    def delete_session(cls, session_id: str) -> bool:
        session_file = cls.get_session_file(session_id)
        deleted = False
        if session_file.exists():
            session_file.unlink()
            deleted = True
            
        # Also clean up recording if exists
        for rec in RECORDINGS_DIR.glob(f"{session_id}.*"):
            try:
                rec.unlink()
            except Exception:
                pass
                
        return deleted

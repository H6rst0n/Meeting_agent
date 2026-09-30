import os
import socket
from pathlib import Path
from typing import List, Optional, Dict, Any
from fastapi import FastAPI, UploadFile, File, Form, HTTPException, Depends
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse, JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from app.config import (
    BASE_DIR, DATA_DIR, SESSIONS_DIR, RECORDINGS_DIR,
    AppSettings, load_settings, save_settings
)
from app.services.storage import StorageService, MeetingSession, TranscriptSegment, QASuggestion
from app.services.ai_service import AIService
from app.services.stt_service import STTService

app = FastAPI(title="Meeting Agent - 即時會議紀錄與提問助手", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Mount static files
STATIC_DIR = Path(__file__).parent / "static"
app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")

@app.get("/")
async def root():
    return FileResponse(STATIC_DIR / "index.html")

# Network Info for Mobile Connection
@app.get("/api/system/network-info")
async def get_network_info():
    """Detect LAN IP to allow convenient mobile phone connections"""
    lan_ip = "127.0.0.1"
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        lan_ip = s.getsockname()[0]
        s.close()
    except Exception:
        pass
    return {
        "lan_ip": lan_ip,
        "default_port": 8000,
        "http_url": f"http://{lan_ip}:8000",
        "https_url": f"https://{lan_ip}:8000"
    }

# Settings API
def mask_key(k: Optional[str]) -> str:
    if not k:
        return ""
    if len(k) <= 8:
        return "********"
    return f"{k[:4]}...{k[-4:]}"

@app.get("/api/config")
async def get_config():
    settings = load_settings()
    return {
        "default_provider": settings.default_provider,
        "has_gemini_key": bool(settings.gemini_api_key),
        "has_openai_key": bool(settings.openai_api_key),
        "has_groq_key": bool(settings.groq_api_key),
        "masked_gemini_key": mask_key(settings.gemini_api_key),
        "masked_openai_key": mask_key(settings.openai_api_key),
        "masked_groq_key": mask_key(settings.groq_api_key),
        "gemini_model": settings.gemini_model,
        "openai_model": settings.openai_model,
        "groq_model": settings.groq_model,
        "speech_language": settings.speech_language,
        "output_language": settings.output_language,
        "stt_provider": settings.stt_provider,
        "auto_summarize_interval_mins": settings.auto_summarize_interval_mins
    }

class ConfigUpdateRequest(BaseModel):
    default_provider: Optional[str] = None
    gemini_api_key: Optional[str] = None
    openai_api_key: Optional[str] = None
    groq_api_key: Optional[str] = None
    gemini_model: Optional[str] = None
    openai_model: Optional[str] = None
    groq_model: Optional[str] = None
    speech_language: Optional[str] = None
    output_language: Optional[str] = None
    stt_provider: Optional[str] = None
    auto_summarize_interval_mins: Optional[int] = None

@app.post("/api/config")
async def update_config(req: ConfigUpdateRequest):
    curr = load_settings()
    if req.default_provider is not None:
        curr.default_provider = req.default_provider
    if req.gemini_api_key is not None and req.gemini_api_key != "":
        curr.gemini_api_key = req.gemini_api_key
    if req.openai_api_key is not None and req.openai_api_key != "":
        curr.openai_api_key = req.openai_api_key
    if req.groq_api_key is not None and req.groq_api_key != "":
        curr.groq_api_key = req.groq_api_key
    if req.gemini_model:
        curr.gemini_model = req.gemini_model
    if req.openai_model:
        curr.openai_model = req.openai_model
    if req.groq_model:
        curr.groq_model = req.groq_model
    if req.speech_language:
        curr.speech_language = req.speech_language
    if req.output_language:
        curr.output_language = req.output_language
    if req.stt_provider:
        curr.stt_provider = req.stt_provider
    if req.auto_summarize_interval_mins is not None:
        curr.auto_summarize_interval_mins = req.auto_summarize_interval_mins
        
    save_settings(curr)
    return {"status": "ok", "message": "設定已成功儲存"}

# Sessions API
@app.get("/api/sessions")
async def list_sessions():
    return StorageService.list_sessions()

@app.get("/api/sessions/{session_id}")
async def get_session(session_id: str):
    sess = StorageService.get_session(session_id)
    if not sess:
        raise HTTPException(status_code=404, detail="找不到此會議紀錄")
    return sess

@app.post("/api/sessions/save")
async def save_session_endpoint(session: MeetingSession):
    saved = StorageService.save_session(session)
    return {"status": "ok", "session": saved}

@app.delete("/api/sessions/{session_id}")
async def delete_session_endpoint(session_id: str):
    success = StorageService.delete_session(session_id)
    return {"status": "ok", "deleted": success}

# Audio Upload & Retrieval
@app.post("/api/sessions/{session_id}/audio")
async def upload_session_audio(session_id: str, file: UploadFile = File(...)):
    filename = f"{session_id}_{file.filename}"
    filepath = RECORDINGS_DIR / filename
    with open(filepath, "wb") as f:
        content = await file.read()
        f.write(content)
        
    # Update session with audio filename
    sess = StorageService.get_session(session_id)
    if sess:
        sess.audio_filename = filename
        StorageService.save_session(sess)
        
    return {"status": "ok", "filename": filename, "size": len(content)}

@app.get("/api/sessions/{session_id}/audio")
async def get_session_audio(session_id: str):
    sess = StorageService.get_session(session_id)
    if not sess or not sess.audio_filename:
        raise HTTPException(status_code=404, detail="無音檔紀錄")
    filepath = RECORDINGS_DIR / sess.audio_filename
    if not filepath.exists():
        raise HTTPException(status_code=404, detail="音檔檔案不存在")
    return FileResponse(filepath, media_type="audio/webm")

# AI Services
class SummarizeRequest(BaseModel):
    session_id: Optional[str] = None
    transcript_text: str
    output_language: str = "zh-TW"
    is_live: bool = False

@app.post("/api/summarize")
async def summarize_meeting(req: SummarizeRequest):
    if not req.transcript_text.strip():
        raise HTTPException(status_code=400, detail="逐字稿內容為空，無法生成摘要")
        
    summary = await AIService.generate_summary(
        transcript_text=req.transcript_text,
        output_lang=req.output_language,
        is_live=req.is_live
    )
    
    # Auto-save to session if session_id provided
    if req.session_id:
        sess = StorageService.get_session(req.session_id)
        if sess:
            if req.is_live:
                sess.live_summary = summary
            else:
                sess.final_summary = summary
            StorageService.save_session(sess)
            
    return {"summary": summary, "is_live": req.is_live}

class QARequest(BaseModel):
    session_id: Optional[str] = None
    transcript_text: str
    output_language: str = "zh-TW"
    source_language: str = "zh-TW"

@app.post("/api/qa")
async def generate_qa_suggestions_endpoint(req: QARequest):
    if not req.transcript_text.strip():
        raise HTTPException(status_code=400, detail="逐字稿內容為空，無法產生發問建議")
        
    qa_list = await AIService.generate_qa_suggestions(
        transcript_text=req.transcript_text,
        output_lang=req.output_language,
        source_lang=req.source_language
    )
    
    if req.session_id:
        sess = StorageService.get_session(req.session_id)
        if sess:
            sess.qa_suggestions = qa_list
            StorageService.save_session(sess)
            
    return {"questions": [q.model_dump() for q in qa_list]}

class ChatRequest(BaseModel):
    session_id: Optional[str] = None
    query: str
    transcript_text: str
    history: List[Dict[str, str]] = []
    output_language: str = "zh-TW"

@app.post("/api/chat")
async def chat_endpoint(req: ChatRequest):
    if not req.query.strip():
        raise HTTPException(status_code=400, detail="提問問題為空")
        
    answer = await AIService.chat_with_meeting(
        query=req.query,
        transcript_text=req.transcript_text,
        history=req.history,
        output_lang=req.output_language
    )
    return {"answer": answer}

# Audio Chunk STT Endpoint
@app.post("/api/transcribe-chunk")
async def transcribe_chunk(
    audio: UploadFile = File(...),
    language: str = Form("zh")
):
    content = await audio.read()
    text = await STTService.transcribe_audio_chunk(
        audio_bytes=content,
        filename=audio.filename or "chunk.webm",
        language=language
    )
    return {"text": text}

# Meeting Agent (即時會議紀錄與提問助手)

專為**研討會 (Seminar)**、**線上會議 (Online Conference)** 與**實體現場會議 (In-Person Meeting)** 打造的智慧會議助理。

---

## 🌟 核心功能亮點

1. 🎙️ **手機優先體驗 (Mobile-First UI)**
   - 專為手機瀏覽器（iOS Safari / Android Chrome）與電腦設計的響應式介面。
   - 頂部一鍵「開始錄音」，支援動態音訊聲波視覺化 (Waveform Visualizer) 與螢幕常亮防止休眠 (Screen WakeLock)。
   - 支援離線與即時音檔保存，會後可直接在手機播放與下載 `.webm` 音檔。

2. ⚡ **零延遲即時逐字稿 (Real-Time Live Transcript)**
   - 整合瀏覽器原生的 Web Speech API，一邊說話一邊即時呈現字詞與時間標籤（`[00:03:12] 講者：...`）。
   - 支援三種主要收音語言切換：
     - **中文 (台灣 / 普通話)**：`zh-TW` / `zh-CN`
     - **English (英文)**：`en-US`
     - **日本語 (日文)**：`ja-JP`

3. 📊 **雙層次會議摘要系統 (Dual-Stage Summary)**
   - **實時滾動摘要 (Live Catch-up)**：會議中途可隨時點擊更新，列出當前 3~5 點最新進展，適合聽眾分心或中途加入時快速跟上。
   - **完整結案報告 (Final Debrief)**：會議結束時自動梳理出 Markdown 報告，包含：
     - 📌 **核心主旨與背景概覽 (Core Purpose & Overview)**
     - 🔑 **關鍵重點與深入論點 (Key Discussion Points & Insights)**
     - 📋 **結論與行動項目 (Action Items & Decisions)**
     - ⏱️ **演講時序脈絡回顧 (Topic Highlights)**

4. 💡 **專為研討會打造：講者提問與腦力激盪 (Speaker Q&A Ideas)**
   - 會議結束或問答環節前，AI 會自動從逐字稿論點中挖掘出高水準問題：
     - **技術深探 (Deep Dive)**：針對演算法、數據或方法論細節追問。
     - **邊界挑戰 (Critical Cases)**：極端條件、成本、瓶頸與競品比較。
     - **未來激盪 (Future Synergies)**：跨領域整合與商業落地可能性。
   - **講者語言翻譯對照**：若演講為外語（如日語或英語研討會），系統會同時提供**使用者語言**與**講者語言對照版**，並附帶一鍵複製按鈕，方便直接在 Slido、Teams、Zoom 聊天室發問或現場唸出。

5. 💬 **AI 會議即時秘書 (Interactive Copilot)**
   - 隨時詢問會議中提到的細節，例如「剛剛第三點講者提到什麼？」或「請幫我草擬一份向講者交流提問的開場白」。

6. 🌐 **靈活的 AI 模型提供商支援**
   - 支援 **Google Gemini**（推薦：Gemini 2.5 Flash / 1.5 Flash，長文本支援度高、速度快）。
   - 支援 **OpenAI**（GPT-4o / GPT-4o-mini）。
   - 支援 **Groq**（極速 Llama 3.3 70B）。
   - 內建 **離線測試模式 (Mock Mode)**：尚未設定 API Key 也能完整體驗所有介面與流程。

7. 📤 **完整匯出功能**
   - 匯出為 Markdown (`.md`)
   - 匯出為純文字 (`.txt`)
   - 匯出為 JSON (`.json`)
   - 下載會議錄音檔 (`.webm`)

---

## 🚀 快速啟動指南

### 1. 安裝環境與依賴套件

已在虛擬環境 `.venv` 安裝好所需套件。若需手動安裝，可執行：
```bash
uv pip install -r requirements.txt
```

### 2. 啟動服務

#### 電腦端本機使用：
```bash
.\.venv\Scripts\python run.py
```
啟動後打開瀏覽器訪問：`http://localhost:8000`

#### 📱 手機端存取（推薦啟用 HTTPS 以允許麥克風權限）：
手機瀏覽器（iOS Safari / Chrome）要求非本機 IP 必須使用 HTTPS 才能啟用麥克風。系統內建自動生成自簽憑證功能：
```bash
.\.venv\Scripts\python run.py --ssl
```
1. 確保手機與電腦連接在**同一個 Wi-Fi 網路**。
2. 在手機瀏覽器輸入終端機顯示的網址（例如：`https://192.168.18.199:8000`）。
3. 手機若提示「連線不是私人連線/此網站不安全」，點選**「進階」➜「繼續前往」**即可。
4. 點選瀏覽器提示的**「允許麥克風」**，即可在手機上點擊大麥克風按鈕開始錄音收音！

---

## ⚙️ API Key 設定方式

有兩種方式可配置您的 AI API Key：

1. **直接在手機/電腦網頁設定**：
   - 點擊右上角「⚙️ 設定」圖示。
   - 貼上您的 Gemini API Key 或 OpenAI / Groq API Key，點擊「儲存設定」即可立即生效，無需重啟服務。
2. **透過 `.env` 檔案配置**：
   - 複製 `.env.example` 為 `.env`。
   - 填入 `GEMINI_API_KEY=AIzaSy...` 即可。

---

## 📁 專案檔案結構

```
E:\antigravity\meeting_agent\
├── app\
│   ├── __init__.py
│   ├── config.py              # 配置管理與動態持久化
│   ├── main.py                # FastAPI 核心路由與靜態資源代理
│   ├── services\
│   │   ├── __init__.py
│   │   ├── ai_service.py      # LLM 摘要、講者提問與對話服務 (Gemini/OpenAI/Groq)
│   │   ├── stt_service.py     # 雲端音訊轉錄服務 (Whisper/Gemini Audio)
│   │   └── storage.py         # 會議紀錄與音檔持久化管理
│   └── static\
│       ├── index.html         # 手機優化之前端單頁應用
│       ├── manifest.json      # PWA 支援配置
│       ├── css\
│       │   └── style.css      # 動態聲波動畫、Markdown 樣式與手機安全區
│       └── js\
│           ├── api.js         # 前後端 REST 通訊模組
│           ├── audio.js       # 麥克風音訊採集、聲波視覺化與螢幕防休眠
│           ├── speech.js      # Web Speech API 即時串流語音轉錄
│           └── app.js         # 前端應用狀態機、計時器、標籤切換與匯出
├── data\
│   ├── sessions\              # 儲存歷史會議紀錄 (.json)
│   ├── recordings\            # 儲存會議錄音檔 (.webm)
│   └── cert.pem / key.pem     # 手機區網專用自簽憑證
├── .env.example               # 環境變數設定範本
├── requirements.txt           # Python 依賴清單
├── run.py                     # 一鍵啟動腳本 (支援手機自簽 SSL 與區網 IP 偵測)
└── README.md                  # 專案詳細說明文件
```

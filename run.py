import os
import sys
import socket
import argparse
from pathlib import Path
import uvicorn

BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR / "data"
CERT_FILE = DATA_DIR / "cert.pem"
KEY_FILE = DATA_DIR / "key.pem"

def get_lan_ip() -> str:
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except Exception:
        return "127.0.0.1"

def generate_self_signed_cert(lan_ip: str):
    from cryptography import x509
    from cryptography.x509.oid import NameOID
    from cryptography.hazmat.primitives import hashes, serialization
    from cryptography.hazmat.primitives.asymmetric import rsa
    import datetime
    import ipaddress

    print("正在為區網 IP 生成自簽署 SSL 憑證（供手機麥克風權限使用）...")
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    
    subject = issuer = x509.Name([
        x509.NameAttribute(NameOID.COUNTRY_NAME, "TW"),
        x509.NameAttribute(NameOID.ORGANIZATION_NAME, "MeetingAgent"),
        x509.NameAttribute(NameOID.COMMON_NAME, lan_ip),
    ])

    san_list = [
        x509.DNSName("localhost"),
        x509.IPAddress(ipaddress.ip_address("127.0.0.1")),
    ]
    try:
        san_list.append(x509.IPAddress(ipaddress.ip_address(lan_ip)))
    except Exception:
        san_list.append(x509.DNSName(lan_ip))

    cert = (
        x509.CertificateBuilder()
        .subject_name(subject)
        .issuer_name(issuer)
        .public_key(key.public_key())
        .serial_number(x509.random_serial_number())
        .not_valid_before(datetime.datetime.now(datetime.timezone.utc))
        .not_valid_after(datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(days=365))
        .add_extension(x509.SubjectAlternativeName(san_list), critical=False)
        .sign(key, hashes.SHA256())
    )

    DATA_DIR.mkdir(parents=True, exist_ok=True)
    with open(KEY_FILE, "wb") as f:
        f.write(key.private_bytes(
            encoding=serialization.Encoding.PEM,
            format=serialization.PrivateFormat.TraditionalOpenSSL,
            encryption_algorithm=serialization.NoEncryption(),
        ))

    with open(CERT_FILE, "wb") as f:
        f.write(cert.public_bytes(serialization.Encoding.PEM))

    print(f"憑證已生成至: {CERT_FILE} 與 {KEY_FILE}")

def main():
    parser = argparse.ArgumentParser(description="啟動 Meeting Agent 會議助理服務")
    parser.add_argument("--host", default="0.0.0.0", help="監聽主機位址 (預設 0.0.0.0)")
    parser.add_argument("--port", type=int, default=8000, help="通訊埠 (預設 8000)")
    parser.add_argument("--ssl", action="store_true", help="啟用 HTTPS（推薦手機連線使用，確保麥克風收音權限）")
    parser.add_argument("--reload", action="store_true", help="啟用熱重載模式 (開發除錯用)")

    args = parser.parse_args()
    lan_ip = get_lan_ip()

    ssl_keyfile = None
    ssl_certfile = None

    if args.ssl:
        if not CERT_FILE.exists() or not KEY_FILE.exists():
            generate_self_signed_cert(lan_ip)
        ssl_keyfile = str(KEY_FILE)
        ssl_certfile = str(CERT_FILE)
        protocol = "https"
    else:
        protocol = "http"

    print("=" * 60)
    print("🎙️  Meeting Agent 會議記錄與提問助手已啟動！")
    print("=" * 60)
    print(f"💻 電腦本機存取：")
    print(f"   {protocol}://localhost:{args.port}")
    print(f"📱 手機端存取 (同一 Wi-Fi 網路)：")
    print(f"   {protocol}://{lan_ip}:{args.port}")
    if args.ssl:
        print("   ※ 手機瀏覽器提示安全警告時，請點選「進階」➜「繼續前往」即可授權麥克風。")
    else:
        print("   ※ 提示：手機如需跨區網使用麥克風，建議加上 --ssl 參數啟動 HTTPS。")
    print("=" * 60)

    uvicorn.run(
        "app.main:app",
        host=args.host,
        port=args.port,
        ssl_keyfile=ssl_keyfile,
        ssl_certfile=ssl_certfile,
        reload=args.reload
    )

if __name__ == "__main__":
    main()

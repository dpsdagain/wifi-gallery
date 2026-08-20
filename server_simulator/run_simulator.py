"""
Wi-Fi Phone Media Server Simulator (Python)
Simulates Android MediaStore HTTP Server with PIN Auth, HTTP 206 Range Streaming, and Pagination.
"""

import http.server
import socketserver
import os
import json
import urllib.parse
import time
import uuid

PORT = 8080
BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WEB_DIR = os.path.join(BASE_DIR, 'web')

ACTIVE_PIN = "123456"
VALID_TOKENS = set()
FAILED_ATTEMPTS = {}
LOCKOUT_UNTIL = {}
MAX_ATTEMPTS = 5
LOCKOUT_SEC = 300

# Sample media library
SAMPLE_MEDIA = [
    {
        "id": "101",
        "filename": "IMG_20260820_Sunset_Beach.jpg",
        "album": "Camera",
        "type": "image",
        "mimeType": "image/jpeg",
        "sizeBytes": 4404019,
        "sizeFormatted": "4.2 MB",
        "dimensions": "4000x3000",
        "dateFormatted": "August 20, 2026",
        "dateGroupTitle": "Today - August 20, 2026",
        "dateTimestamp": 1787210000,
        "path": "/storage/emulated/0/DCIM/Camera/IMG_20260820_Sunset_Beach.jpg",
        "color": "#f97316",
    },
    {
        "id": "102",
        "filename": "IMG_20260820_Coffee_Shop.jpg",
        "album": "Camera",
        "type": "image",
        "mimeType": "image/jpeg",
        "sizeBytes": 3218944,
        "sizeFormatted": "3.1 MB",
        "dimensions": "4000x3000",
        "dateFormatted": "August 20, 2026",
        "dateGroupTitle": "Today - August 20, 2026",
        "dateTimestamp": 1787208000,
        "path": "/storage/emulated/0/DCIM/Camera/IMG_20260820_Coffee_Shop.jpg",
        "color": "#78350f",
    },
    {
        "id": "103",
        "filename": "VID_20260820_Drone_4K.mp4",
        "album": "Videos",
        "type": "video",
        "mimeType": "video/mp4",
        "sizeBytes": 54525952,
        "sizeFormatted": "52.0 MB",
        "dimensions": "3840x2160 (4K)",
        "durationFormatted": "0:45",
        "dateFormatted": "August 20, 2026",
        "dateGroupTitle": "Today - August 20, 2026",
        "dateTimestamp": 1787205000,
        "path": "/storage/emulated/0/DCIM/Camera/VID_20260820_Drone_4K.mp4",
        "color": "#0284c7",
    },
    {
        "id": "104",
        "filename": "Screenshot_20260819_FlightTicket.png",
        "album": "Screenshots",
        "type": "image",
        "mimeType": "image/png",
        "sizeBytes": 1258291,
        "sizeFormatted": "1.2 MB",
        "dimensions": "1080x2400",
        "dateFormatted": "August 19, 2026",
        "dateGroupTitle": "Yesterday - August 19, 2026",
        "dateTimestamp": 1787120000,
        "path": "/storage/emulated/0/Pictures/Screenshots/Screenshot_20260819_FlightTicket.png",
        "color": "#8b5cf6",
    },
    {
        "id": "105",
        "filename": "IMG_20260819_Family_Dinner.jpg",
        "album": "Camera",
        "type": "image",
        "mimeType": "image/jpeg",
        "sizeBytes": 4819200,
        "sizeFormatted": "4.6 MB",
        "dimensions": "4000x3000",
        "dateFormatted": "August 19, 2026",
        "dateGroupTitle": "Yesterday - August 19, 2026",
        "dateTimestamp": 1787115000,
        "path": "/storage/emulated/0/DCIM/Camera/IMG_20260819_Family_Dinner.jpg",
        "color": "#10b981",
    },
    {
        "id": "106",
        "filename": "WhatsApp_Image_20260818.jpeg",
        "album": "WhatsApp",
        "type": "image",
        "mimeType": "image/jpeg",
        "sizeBytes": 2048576,
        "sizeFormatted": "2.0 MB",
        "dimensions": "1600x1200",
        "dateFormatted": "August 18, 2026",
        "dateGroupTitle": "August 18, 2026",
        "dateTimestamp": 1787030000,
        "path": "/storage/emulated/0/WhatsApp/WhatsApp Images/WhatsApp_Image_20260818.jpeg",
        "color": "#059669",
    },
    {
        "id": "107",
        "filename": "Downloaded_Wallpaper_4K.jpg",
        "album": "Download",
        "type": "image",
        "mimeType": "image/jpeg",
        "sizeBytes": 6291456,
        "sizeFormatted": "6.0 MB",
        "dimensions": "3840x2160",
        "dateFormatted": "August 15, 2026",
        "dateGroupTitle": "August 15, 2026",
        "dateTimestamp": 1786770000,
        "path": "/storage/emulated/0/Download/Downloaded_Wallpaper_4K.jpg",
        "color": "#ec4899",
    },
    {
        "id": "108",
        "filename": "VID_20260815_Concert.mp4",
        "album": "Videos",
        "type": "video",
        "mimeType": "video/mp4",
        "sizeBytes": 89128960,
        "sizeFormatted": "85.0 MB",
        "dimensions": "1920x1080",
        "durationFormatted": "1:32",
        "dateFormatted": "August 15, 2026",
        "dateGroupTitle": "August 15, 2026",
        "dateTimestamp": 1786765000,
        "path": "/storage/emulated/0/Movies/VID_20260815_Concert.mp4",
        "color": "#f59e0b",
    },
]

def generate_svg_data(item):
    color = item.get("color", "#3b82f6")
    filename = item.get("filename", "")
    is_vid = item.get("type") == "video"
    icon = "▶" if is_vid else "📷"
    
    svg = f"""<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400" viewBox="0 0 400 400">
      <defs>
        <linearGradient id="grad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="{color}" stop-opacity="0.9" />
          <stop offset="100%" stop-color="{color}" stop-opacity="0.6" />
        </linearGradient>
      </defs>
      <rect width="400" height="400" fill="url(#grad)" rx="16" />
      <circle cx="200" cy="180" r="50" fill="rgba(255,255,255,0.2)" />
      <text x="200" y="195" font-size="44" text-anchor="middle" fill="#ffffff">{icon}</text>
      <text x="200" y="320" font-size="16" font-family="sans-serif" font-weight="bold" text-anchor="middle" fill="#ffffff">{filename[:24]}</text>
      <text x="200" y="350" font-size="13" font-family="sans-serif" text-anchor="middle" fill="rgba(255,255,255,0.8)">{item.get('sizeFormatted', '')} • {item.get('dimensions', '')}</text>
    </svg>"""
    return svg.encode('utf-8')

class GalleryRequestHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=WEB_DIR, **kwargs)

    def _check_auth(self, params):
        auth_header = self.headers.get('Authorization', '')
        query_token = params.get('token', [''])[0]
        token = auth_header.replace('Bearer ', '').strip() if auth_header.startswith('Bearer ') else query_token
        return token in VALID_TOKENS

    def do_POST(self):
        parsed = urllib.parse.urlparse(self.path)
        client_ip = self.client_address[0]

        if parsed.path == '/api/auth/login':
            now = time.time()
            if client_ip in LOCKOUT_UNTIL and now < LOCKOUT_UNTIL[client_ip]:
                rem = int(LOCKOUT_UNTIL[client_ip] - now)
                self._send_json({"error": f"Too many failed attempts. Locked out for {rem}s", "locked": True}, 429)
                return

            length = int(self.headers.get('Content-Length', 0))
            body = self.rfile.read(length).decode('utf-8') if length > 0 else '{}'
            try:
                data = json.loads(body)
                pin = data.get('pin', '').strip()
            except:
                pin = ''

            if pin == ACTIVE_PIN:
                FAILED_ATTEMPTS.pop(client_ip, None)
                token = str(uuid.uuid4())
                VALID_TOKENS.add(token)
                self._send_json({"authenticated": True, "token": token}, 200)
            else:
                attempts = FAILED_ATTEMPTS.get(client_ip, 0) + 1
                FAILED_ATTEMPTS[client_ip] = attempts
                if attempts >= MAX_ATTEMPTS:
                    LOCKOUT_UNTIL[client_ip] = now + LOCKOUT_SEC
                    self._send_json({"error": "Too many failed attempts. Locked out for 5 minutes.", "locked": True}, 429)
                else:
                    rem = MAX_ATTEMPTS - attempts
                    self._send_json({"error": f"Incorrect PIN. {rem} attempts remaining.", "authenticated": False}, 401)
            return

        self._send_json({"error": "Not Found"}, 404)

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        params = urllib.parse.parse_qs(parsed.query)

        # Login via GET query (e.g. from QR code link ?pin=123456)
        if parsed.path == '/api/auth/login':
            client_ip = self.client_address[0]
            pin = params.get('pin', [''])[0].strip()
            if pin == ACTIVE_PIN:
                token = str(uuid.uuid4())
                VALID_TOKENS.add(token)
                self._send_json({"authenticated": True, "token": token}, 200)
            else:
                self._send_json({"error": "Invalid PIN", "authenticated": False}, 401)
            return

        # Check Auth on all /api/* endpoints
        if parsed.path.startswith('/api/'):
            if not self._check_auth(params):
                self._send_json({"error": "Unauthorized: PIN authentication required"}, 401)
                return

        if parsed.path == '/api/device-info':
            self._send_json({
                "model": "Samsung Galaxy S24 Ultra (Simulated)",
                "storageUsedGB": 64.5,
                "storageTotalGB": 256.0,
                "batteryPercent": 88,
                "serverUptime": "Active"
            })
            return

        if parsed.path == '/api/albums':
            counts = {"Camera": 0, "WhatsApp": 0, "Screenshots": 0, "Videos": 0, "Download": 0}
            for it in SAMPLE_MEDIA:
                alb = it.get("album", "Camera")
                if alb in counts:
                    counts[alb] += 1
                if it.get("type") == "video":
                    counts["Videos"] += 1

            albums_list = [
                {"id": "Camera", "name": "Camera (DCIM)", "count": counts["Camera"], "icon": "📷"},
                {"id": "WhatsApp", "name": "WhatsApp Media", "count": counts["WhatsApp"], "icon": "💬"},
                {"id": "Screenshots", "name": "Screenshots", "count": counts["Screenshots"], "icon": "📱"},
                {"id": "Videos", "name": "Videos Only", "count": counts["Videos"], "icon": "🎬"},
                {"id": "Download", "name": "Downloads", "count": counts["Download"], "icon": "📥"},
            ]
            self._send_json(albums_list)
            return

        if parsed.path == '/api/media':
            target_album = params.get('album', ['all'])[0]
            limit = int(params.get('limit', ['100'])[0])
            offset = int(params.get('offset', ['0'])[0])

            if target_album == 'all':
                items = SAMPLE_MEDIA
            elif target_album == 'Videos':
                items = [it for it in SAMPLE_MEDIA if it.get("type") == "video"]
            else:
                items = [it for it in SAMPLE_MEDIA if it.get("album") == target_album]

            total = len(items)
            paged_items = items[offset:offset + limit] if offset < total else []
            has_more = (offset + len(paged_items)) < total

            self._send_json({
                "items": paged_items,
                "total": total,
                "offset": offset,
                "limit": limit,
                "hasMore": has_more
            })
            return

        if parsed.path == '/api/thumbnail' or parsed.path == '/api/file':
            item_id = params.get('id', [''])[0]
            item = next((it for it in SAMPLE_MEDIA if it["id"] == item_id), SAMPLE_MEDIA[0])
            svg_data = generate_svg_data(item)
            total_length = len(svg_data)

            range_header = self.headers.get('Range')
            if range_header and range_header.startswith('bytes='):
                # HTTP 206 Partial Content
                try:
                    ranges = range_header.replace('bytes=', '').split('-')
                    start = int(ranges[0]) if ranges[0] else 0
                    end = int(ranges[1]) if len(ranges) > 1 and ranges[1] else total_length - 1
                    if start >= total_length:
                        self.send_response(416)
                        self.send_header('Content-Range', f'bytes */{total_length}')
                        self.end_headers()
                        return
                    end = min(end, total_length - 1)
                    content_length = end - start + 1

                    self.send_response(206)
                    self.send_header('Content-Type', 'image/svg+xml')
                    self.send_header('Accept-Ranges', 'bytes')
                    self.send_header('Content-Range', f'bytes {start}-{end}/{total_length}')
                    self.send_header('Content-Length', str(content_length))
                    self.end_headers()
                    self.wfile.write(svg_data[start:end + 1])
                    return
                except:
                    pass

            self.send_response(200)
            self.send_header('Content-Type', 'image/svg+xml')
            self.send_header('Accept-Ranges', 'bytes')
            self.send_header('Content-Length', str(total_length))
            self.send_header('Cache-Control', 'public, max-age=3600')
            self.end_headers()
            self.wfile.write(svg_data)
            return

        # Default static assets
        return super().do_GET()

    def _send_json(self, data, status=200):
        body = json.dumps(data, indent=2).encode('utf-8')
        self.send_response(status)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

def main():
    print("=" * 60)
    print("  🚀 Wi-Fi Phone Gallery Server (Simulator)")
    print("=" * 60)
    print(f"  Web Dashboard:  http://localhost:{PORT}")
    print(f"  Active PIN:     {ACTIVE_PIN}")
    print("  Press Ctrl+C to stop.")
    print("=" * 60)

    socketserver.TCPServer.allow_reuse_address = True
    with socketserver.TCPServer(("", PORT), GalleryRequestHandler) as httpd:
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print("\nServer stopped.")

if __name__ == '__main__':
    main()

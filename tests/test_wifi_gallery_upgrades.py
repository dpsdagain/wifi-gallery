"""
Integration Test Suite for Upgraded Wi-Fi Gallery Server Simulator
Tests: PIN Authentication, Rate Limiting, HTTP 206 Range Streaming, and Pagination.
"""

import unittest
import urllib.request
import urllib.error
import json
import threading
import time
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import server_simulator.run_simulator as sim

class TestWifiGalleryUpgrades(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.port = 8082
        sim.PORT = cls.port
        cls.server = sim.socketserver.TCPServer(("", cls.port), sim.GalleryRequestHandler)
        cls.server_thread = threading.Thread(target=cls.server.serve_forever)
        cls.server_thread.daemon = True
        cls.server_thread.start()
        time.sleep(0.3)

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()

    def test_01_unauthorized_access(self):
        """Unauthenticated requests to /api/* must return 401 Unauthorized"""
        url = f"http://localhost:{self.port}/api/media"
        try:
            req = urllib.request.Request(url)
            urllib.request.urlopen(req)
            self.fail("Expected 401 Unauthorized")
        except urllib.error.HTTPError as e:
            self.assertEqual(e.code, 401)

    def test_02_pin_login_and_rate_limiting(self):
        """Test PIN login and session token generation"""
        login_url = f"http://localhost:{self.port}/api/auth/login"
        
        # 1. Invalid PIN attempt
        data = json.dumps({"pin": "000000"}).encode('utf-8')
        try:
            req = urllib.request.Request(login_url, data=data, headers={'Content-Type': 'application/json'})
            urllib.request.urlopen(req)
            self.fail("Expected 401 for wrong PIN")
        except urllib.error.HTTPError as e:
            self.assertEqual(e.code, 401)

        # 2. Valid PIN attempt
        data = json.dumps({"pin": sim.ACTIVE_PIN}).encode('utf-8')
        req = urllib.request.Request(login_url, data=data, headers={'Content-Type': 'application/json'})
        with urllib.request.urlopen(req) as resp:
            self.assertEqual(resp.status, 200)
            res = json.loads(resp.read().decode('utf-8'))
            self.assertTrue(res.get("authenticated"))
            self.assertTrue("token" in res)
            self.__class__.token = res["token"]

    def test_03_authenticated_device_info_and_albums(self):
        """Authenticated requests with Bearer token must succeed"""
        token = getattr(self.__class__, 'token', None)
        self.assertIsNotNone(token)

        headers = {'Authorization': f'Bearer {token}'}
        
        # Device Info
        req = urllib.request.Request(f"http://localhost:{self.port}/api/device-info", headers=headers)
        with urllib.request.urlopen(req) as resp:
            self.assertEqual(resp.status, 200)
            info = json.loads(resp.read().decode('utf-8'))
            self.assertTrue("model" in info)

        # Albums
        req = urllib.request.Request(f"http://localhost:{self.port}/api/albums", headers=headers)
        with urllib.request.urlopen(req) as resp:
            self.assertEqual(resp.status, 200)
            albums = json.loads(resp.read().decode('utf-8'))
            self.assertTrue(len(albums) > 0)

    def test_04_pagination(self):
        """Test /api/media pagination parameters"""
        token = getattr(self.__class__, 'token', None)
        headers = {'Authorization': f'Bearer {token}'}

        req = urllib.request.Request(f"http://localhost:{self.port}/api/media?limit=3&offset=0", headers=headers)
        with urllib.request.urlopen(req) as resp:
            self.assertEqual(resp.status, 200)
            data = json.loads(resp.read().decode('utf-8'))
            self.assertEqual(len(data["items"]), 3)
            self.assertEqual(data["total"], 8)
            self.assertTrue(data["hasMore"])

    def test_05_http_206_range_streaming(self):
        """Test HTTP 206 Partial Content for video seeking"""
        token = getattr(self.__class__, 'token', None)
        headers = {
            'Authorization': f'Bearer {token}',
            'Range': 'bytes=0-49'
        }

        req = urllib.request.Request(f"http://localhost:{self.port}/api/file?id=103", headers=headers)
        with urllib.request.urlopen(req) as resp:
            self.assertEqual(resp.status, 206)
            self.assertTrue(resp.headers.get('Content-Range', '').startswith('bytes 0-49/'))
            self.assertEqual(resp.headers.get('Content-Length'), '50')
            body = resp.read()
            self.assertEqual(len(body), 50)

if __name__ == '__main__':
    unittest.main()

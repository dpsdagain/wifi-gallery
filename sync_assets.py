"""
Asset Copy & Sync Script
Copies wifi_gallery/web/* to wifi_gallery/android_app/app/src/main/assets/web/*
"""

import os
import shutil

DIR_PATH = os.path.dirname(os.path.abspath(__file__))
SRC_WEB = os.path.join(DIR_PATH, 'web')
DEST_ASSETS = os.path.join(DIR_PATH, 'android_app', 'app', 'src', 'main', 'assets', 'web')

def copy_assets():
    os.makedirs(DEST_ASSETS, exist_ok=True)
    shutil.copytree(SRC_WEB, DEST_ASSETS, dirs_exist_ok=True)
    print(f"[OK] Successfully copied web assets to {DEST_ASSETS}")

if __name__ == '__main__':
    copy_assets()

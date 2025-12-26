#!/usr/bin/env python3
"""
Local development server for parsing reMarkable .rm files.
Run this alongside `npm run dev` for local highlight extraction.

Usage:
    python3 -m venv venv
    source venv/bin/activate
    pip install flask rmscene
    python python-server.py

The server will run on http://localhost:5001
"""

from flask import Flask, request, jsonify
import base64
import io

try:
    from rmscene import read_tree
    from rmscene.scene_items import GlyphRange
    RMSCENE_AVAILABLE = True
except ImportError:
    RMSCENE_AVAILABLE = False
    print("WARNING: rmscene not installed. Run: pip install rmscene")

app = Flask(__name__)


def extract_highlights_from_rm(rm_bytes: bytes) -> list:
    """
    Parse a .rm file and extract GlyphRange (highlighted text) items.
    
    Uses rmscene to parse the reMarkable v6 binary format and walks
    the scene tree to find all GlyphRange items (text highlights).
    
    Returns a list of highlight objects with text, color, start, and length.
    """
    if not RMSCENE_AVAILABLE:
        return []
    
    highlights = []
    
    try:
        rm_stream = io.BytesIO(rm_bytes)
        tree = read_tree(rm_stream)
        
        for item in tree.walk():
            if isinstance(item, GlyphRange):
                highlight_text = getattr(item, 'text', '')
                highlight_color = getattr(item, 'color', 0)
                
                if highlight_text:
                    highlights.append({
                        'text': highlight_text,
                        'color': int(highlight_color) if hasattr(highlight_color, '__int__') else highlight_color,
                        'start': getattr(item, 'start', None),
                        'length': getattr(item, 'length', None)
                    })
            
    except Exception as e:
        print(f"Error parsing .rm file: {e}")
    
    return highlights


@app.route('/api/parse-highlights', methods=['POST', 'OPTIONS'])
def parse_highlights():
    """
    Parse .rm files and extract highlights.
    
    Expected request body:
    {
        "rmFiles": [
            {"pageId": "uuid", "rmData": "base64-encoded .rm file"}
        ]
    }
    
    Response:
    {
        "success": true,
        "highlights": [
            {"pageId": "uuid", "highlights": [{"text": "...", "color": 0}]}
        ]
    }
    """
    # Handle CORS preflight
    if request.method == 'OPTIONS':
        response = jsonify({'status': 'ok'})
        response.headers.add('Access-Control-Allow-Origin', '*')
        response.headers.add('Access-Control-Allow-Headers', 'Content-Type')
        response.headers.add('Access-Control-Allow-Methods', 'POST, OPTIONS')
        return response
    
    try:
        data = request.get_json()
        rm_files = data.get('rmFiles', [])
        
        all_highlights = []
        total_highlights = 0
        
        for rm_file in rm_files:
            page_id = rm_file.get('pageId', '')
            rm_data_b64 = rm_file.get('rmData', '')
            
            if not rm_data_b64:
                continue
            
            try:
                rm_bytes = base64.b64decode(rm_data_b64)
                highlights = extract_highlights_from_rm(rm_bytes)
                
                if highlights:
                    all_highlights.append({
                        'pageId': page_id,
                        'highlights': highlights
                    })
                    total_highlights += len(highlights)
            except Exception as e:
                print(f"Error parsing page {page_id}: {e}")
                continue
        
        if total_highlights > 0:
            print(f"Extracted {total_highlights} highlights from {len(all_highlights)} pages")
        
        response = jsonify({'success': True, 'highlights': all_highlights})
        response.headers.add('Access-Control-Allow-Origin', '*')
        return response
        
    except Exception as e:
        response = jsonify({'success': False, 'error': str(e)})
        response.headers.add('Access-Control-Allow-Origin', '*')
        return response, 500


@app.route('/health', methods=['GET'])
def health():
    """Health check endpoint."""
    return jsonify({
        'status': 'ok',
        'rmscene_available': RMSCENE_AVAILABLE
    })


if __name__ == '__main__':
    print("=" * 50)
    print("reMarkable Highlight Parser - Local Development Server")
    print("=" * 50)
    if RMSCENE_AVAILABLE:
        print("✓ rmscene is available")
    else:
        print("✗ rmscene is NOT available")
        print("  Install with: pip install rmscene")
    print()
    print("Server running at: http://localhost:5001")
    print("API endpoint: http://localhost:5001/api/parse-highlights")
    print("=" * 50)
    app.run(host='0.0.0.0', port=5001, debug=True)

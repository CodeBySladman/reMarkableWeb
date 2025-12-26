"""
Vercel serverless function for parsing reMarkable .rm files.
Extracts text highlights (GlyphRange) from reMarkable firmware 3.0+ documents.
"""

from http.server import BaseHTTPRequestHandler
import json
import base64
import io

from rmscene import read_tree
from rmscene.scene_items import GlyphRange


class handler(BaseHTTPRequestHandler):

    def do_OPTIONS(self):
        """Handle CORS preflight requests."""
        self.send_response(200)
        self.send_header('Access-Control-Allow-Credentials', 'true')
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'X-Requested-With, Content-type')
        self.end_headers()

    def do_POST(self):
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
        self.send_response(200)
        self.send_header('Access-Control-Allow-Credentials', 'true')
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'X-Requested-With, Content-type')
        self.send_header('Content-type', 'application/json')
        self.end_headers()

        try:
            content_length = int(self.headers['Content-Length'])
            post_data = self.rfile.read(content_length)
            request_data = json.loads(post_data.decode('utf-8'))
            
            rm_files = request_data.get('rmFiles', [])
            all_highlights = []
            
            for rm_file in rm_files:
                page_id = rm_file.get('pageId', '')
                rm_data_b64 = rm_file.get('rmData', '')
                
                if not rm_data_b64:
                    continue
                
                try:
                    rm_bytes = base64.b64decode(rm_data_b64)
                    highlights = self._extract_highlights_from_rm(rm_bytes)
                    
                    if highlights:
                        all_highlights.append({
                            'pageId': page_id,
                            'highlights': highlights
                        })
                except Exception as e:
                    # Continue processing other files on error
                    continue
            
            response = json.dumps({'success': True, 'highlights': all_highlights})
            self.wfile.write(response.encode('utf-8'))
            
        except Exception as e:
            error_response = json.dumps({'success': False, 'error': str(e)})
            self.wfile.write(error_response.encode('utf-8'))

    def _extract_highlights_from_rm(self, rm_bytes: bytes) -> list:
        """
        Parse a .rm file and extract GlyphRange (highlighted text) items.
        
        Uses rmscene to parse the reMarkable v6 binary format and walks
        the scene tree to find all GlyphRange items (text highlights).
        
        Returns a list of highlight objects with text, color, start, and length.
        """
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
        except Exception:
            # Return empty list on parse errors
            pass
        
        return highlights

import type { NextApiRequest, NextApiResponse } from "next";
import { remarkable } from "rmapi-js";
import axios from "axios";

type Highlight = {
  text: string;
  color: number;
  start?: number;
  length?: number;
};

// Get the Python API URL
// - In production (Vercel): use relative path /api/parse-highlights
// - In development: use local Flask server at http://localhost:5001
const PYTHON_API_URL = process.env.PYTHON_API_URL || 
  (process.env.NODE_ENV === "development" 
    ? "http://localhost:5001/api/parse-highlights" 
    : "/api/parse-highlights");

export default async (
  req: NextApiRequest,
  res: NextApiResponse<{ highlights: Highlight[][] }>
) => {
  try {
    if (req.method === "GET") {
      const { fileHash } = req.query;

      if (!fileHash || typeof fileHash !== "string") {
        return res.status(400).send({ success: false, error: "Missing fileHash" } as any);
      }

      const authHeader = req.headers.authorization;
      if (!authHeader) {
        return res.status(401).send({ success: false, error: "No authorization header" } as any);
      }

      const token = authHeader.replace("Bearer ", "");
      const api = await remarkable(token);

      // Get the entries (files) within this document
      const { entries } = await api.raw.getEntries(fileHash);

      // Find .rm files (these contain the v6 format highlights as GlyphRange)
      const rmEntries = entries.filter((e) => e.id.endsWith(".rm"));
      const contentEntry = entries.find((e) => e.id.endsWith(".content"));

      if (!contentEntry) {
        return res.status(200).json({ highlights: [] });
      }

      // Get the content to find page order
      const content = await api.raw.getContent(contentEntry.hash);
      
      // Handle both PDF (simple pages array) and EPUB (cPages.pages array with id property)
      let pages: string[] = [];
      if (content.pages && Array.isArray(content.pages)) {
        // PDF format: pages is an array of string IDs
        pages = content.pages;
      } else if ((content as any).cPages?.pages) {
        // EPUB format: cPages.pages is an array of objects with id property
        pages = (content as any).cPages.pages.map((p: any) => p.id);
      }

      // Download .rm files and prepare them for the Python API
      const rmFiles: { pageId: string; rmData: string }[] = [];

      for (const entry of rmEntries) {
        try {
          // Extract page ID from entry id (e.g., "docid/pageid.rm")
          const parts = entry.id.split("/");
          const pageId = parts[parts.length - 1]?.replace(".rm", "");
          
          if (!pageId) continue;

          // Download the .rm file as binary data using getHash (returns Uint8Array)
          const rmBytes = await api.raw.getHash(entry.hash);
          
          // Convert to base64 for transmission to Python API
          const rmBase64 = Buffer.from(rmBytes).toString("base64");
          
          rmFiles.push({
            pageId,
            rmData: rmBase64,
          });
        } catch (e: any) {
          console.error("Error downloading .rm file:", entry.id, e.message);
        }
      }

      // If no .rm files, return empty
      if (rmFiles.length === 0) {
        return res.status(200).json({ highlights: [] });
      }

      // Send .rm files to Python API for parsing
      let parsedHighlights: { pageId: string; highlights: Highlight[] }[] = [];
      
      try {
        // For production, we need to construct the full URL for the Python serverless function
        let pythonApiUrl = PYTHON_API_URL;
        if (!PYTHON_API_URL.startsWith("http")) {
          const baseUrl = process.env.VERCEL_URL 
            ? `https://${process.env.VERCEL_URL}` 
            : `http://localhost:${process.env.PORT || 3000}`;
          pythonApiUrl = `${baseUrl}${PYTHON_API_URL}`;
        }

        const pythonResponse = await axios.post(pythonApiUrl, {
          rmFiles,
        }, {
          headers: {
            "Content-Type": "application/json",
          },
          timeout: 30000, // 30 second timeout for large documents
        });

        if (pythonResponse.data.success) {
          parsedHighlights = pythonResponse.data.highlights || [];
        } else {
          console.error("Python API error:", pythonResponse.data.error);
        }
      } catch (e: any) {
        console.error("Error calling Python API:", e.message);
        // Continue with empty highlights rather than failing completely
      }

      // Create a map of pageId to highlights
      const highlightsMap: { [pageId: string]: Highlight[] } = {};
      for (const page of parsedHighlights) {
        highlightsMap[page.pageId] = page.highlights;
      }

      // Map highlights to pages in order and process them
      const processedHighlights = pages.map((pageId) => {
        const pageHighlights = highlightsMap[pageId] || [];
        
        // Sort by start position if available
        const sorted = [...pageHighlights].sort((a, b) => (a.start || 0) - (b.start || 0));
        
        // Merge adjacent highlights with same color
        return sorted.reduce((acc: Highlight[], highlight, index) => {
          const previousElement = sorted[index - 1];
          if (
            previousElement &&
            previousElement.start !== undefined &&
            previousElement.length !== undefined &&
            highlight.start !== undefined &&
            previousElement.color === highlight.color &&
            (previousElement.start + previousElement.length + 1 === highlight.start ||
              previousElement.start + previousElement.length + 2 === highlight.start ||
              previousElement.start + previousElement.length + 3 === highlight.start)
          ) {
            const previousEntry = acc[acc.length - 1];
            return [
              ...acc.slice(0, acc.length - 1),
              {
                text: previousEntry.text + " " + highlight.text,
                color: highlight.color,
              },
            ];
          }
          return [...acc, { text: highlight.text, color: highlight.color }];
        }, []);
      });
      
      res.status(200).json({ highlights: processedHighlights });
    }
  } catch (e: any) {
    console.error("Highlights error:", e.message);
    return res.status(500).send({ success: false, error: e.message } as any);
  }
};

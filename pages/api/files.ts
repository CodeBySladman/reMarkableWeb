import type { NextApiRequest, NextApiResponse } from "next";
import { remarkable } from "rmapi-js";

type Data = {
  files: File[];
};

type File = {
  id: string;
  hash: string;
  type: "DocumentType" | "CollectionType";
  visibleName: string;
  lastModified: string;
  fileType?: "pdf" | "epub";
  parent: string;
  pinned: boolean;
  lastOpened: string;
};

export default async (req: NextApiRequest, res: NextApiResponse<Data>) => {
  try {
    if (req.method === "GET") {
      // Extract the device token from the Authorization header
      const authHeader = req.headers.authorization;
      if (!authHeader) {
        return res.status(401).send({ success: false, error: "No authorization header" } as any);
      }
      
      // The token should be passed as "Bearer <token>"
      const token = authHeader.replace("Bearer ", "");
      
      // Create remarkable API instance with the token
      const api = await remarkable(token);
      
      // List all items using the new API
      const items = await api.listItems();
      
      // Map to the expected format
      const files: File[] = items.map((item) => ({
        id: item.id,
        hash: item.hash,
        type: item.type,
        visibleName: item.visibleName,
        lastModified: item.lastModified,
        fileType: item.fileType,
        parent: item.parent,
        pinned: item.pinned,
        lastOpened: item.lastOpened,
      }));
      
      res.status(200).json({ files });
    }
  } catch (e: any) {
    console.error("Files error:", {
      message: e.message,
      stack: e.stack,
    });
    return res.status(500).send({ success: false, error: e.message });
  }
};

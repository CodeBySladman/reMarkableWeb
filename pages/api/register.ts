import type { NextApiRequest, NextApiResponse } from "next";
import axios from "axios";
import { v4 } from "uuid";

type Data = {
  deviceToken: string;
};

export default async (
  req: NextApiRequest & { body: { code: string } },
  res: NextApiResponse<Data>
) => {
  try {
    if (req.method === "POST") {
      const code = req.body.code;
      const result = await axios.post<string>(
        "https://webapp-prod.cloud.remarkable.engineering/token/json/2/device/new",
        {
          code,
          deviceDesc: "browser-chrome",
          deviceID: v4(),
        },
        {
          headers: {
            "Authorization": "Bearer",
          },
        }
      );
      res.status(200).json({ deviceToken: result.data });
    }
  } catch (e: any) {
    console.error("Registration error:", {
      status: e.response?.status,
      data: e.response?.data,
      message: e.message,
    });
    return res.status(500).send({ 
      success: false, 
      error: e.response?.data || e.message 
    });
  }
};

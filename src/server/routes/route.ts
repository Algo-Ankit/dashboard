import type { Request, Response } from "express";

export type Route = {
  method: "get" | "post" | "patch" | "put" | "delete";
  path: string;
  handle: (req: Request, res: Response) => Promise<void>;
};

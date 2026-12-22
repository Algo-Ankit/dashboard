import type { Request, Response } from "express";

export type Route = {
  method: "get" | "post" | "patch" | "put" | "delete";
  path: string;
  allowQuery?: boolean;
  noBody?: boolean;
  handle: (req: Request, res: Response) => Promise<void>;
};

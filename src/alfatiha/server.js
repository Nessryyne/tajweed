import express from "express";
import { createProxyMiddleware } from "http-proxy-middleware";

const app = express();

app.use(
  "/",
  createProxyMiddleware({
    target: "http://localhost:8080", // your Vite port
    changeOrigin: true,
    ws: true,
  })
);

app.listen(3000, () => {
  console.log("Proxy running on http://localhost:3000");
});
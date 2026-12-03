import express from "express";
import { apiTrace } from "@lognix/traceon";

const app = express();
app.use(express.json());
app.use(
  apiTrace({
    logRequest: true,
    captureHeaders: true,
    captureRequestBody: true,
    maskFields: ["privateNote"],
  }),
);

app.get("/health", (request, response) => {
  response.json({
    status: "ok",
    requestId: request.apiTrace.requestId,
  });
});

app.post("/users", (request, response) => {
  response.status(201).json({
    accepted: true,
    email: request.body.email,
  });
});

app.listen(3000, () => {
  console.info("Example API listening at http://localhost:3000");
});

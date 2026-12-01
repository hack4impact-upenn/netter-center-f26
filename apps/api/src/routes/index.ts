import { Hono } from "hono";
import auth from "./auth";
import box from "./box";
import { createBoxTestRoutes } from "./box-test";
import storage from "./storage";
import llm from "./llm";
import payments from "./payments";
import intake from "./intake";
import notifications from "./notifications";
import students from "./students";
import templates from "./templates";

export function registerRoutes(app: Hono) {
  app.route("/api/auth", auth);
  app.route("/api/box", box);
  app.route("/api/box/test", createBoxTestRoutes());
  app.route("/api/storage", storage);
  app.route("/api/llm", llm);
  app.route("/api/payments", payments);
  app.route("/api/intake", intake);
  app.route("/api/notifications", notifications);
  app.route("/api/students", students);
  app.route("/api/templates", templates);
}

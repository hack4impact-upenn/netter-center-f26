import { Hono } from "hono";
import auth from "./auth";
import box from "./box";
import { createBoxTestRoutes } from "./box-test";
import notifications from "./notifications";
import students from "./students";
import templates from "./templates";
import team from "./team";
import classes from "./class";
import settings from "./settings";

export function registerRoutes(app: Hono) {
  app.route("/api/auth", auth);
  app.route("/api/box", box);
  app.route("/api/box/test", createBoxTestRoutes());
  app.route("/api/notifications", notifications);
  app.route("/api/students", students);
  app.route("/api/templates", templates);
  app.route("/api/team", team);
  app.route("/api/class", classes);
  app.route("/api/settings", settings);
}

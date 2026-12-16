import { type RouteConfig, index, route } from "@react-router/dev/routes";

export default [
  index("routes/home.tsx", { id: "portfolio" }),
  route("workbench", "routes/workbench.tsx"),
  route("home", "routes/home.tsx", { id: "home" }),
] satisfies RouteConfig;

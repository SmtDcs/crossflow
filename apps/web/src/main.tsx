import { createRoot } from "react-dom/client";
import "@fontsource/instrument-serif/latin-400.css";
import "@fontsource/instrument-serif/latin-400-italic.css";
import "./style.css";
import Landing from "./landing/Landing";

const root = createRoot(document.getElementById("root")!);
if (/^\/app\/?$/.test(location.pathname)) {
  document.title = "CrossFlow · Clearing desk";
  import("./Desk").then(({ default: Desk }) => root.render(<Desk />));
} else {
  root.render(<Landing />);
}

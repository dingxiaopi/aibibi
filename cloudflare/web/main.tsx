import * as ReactDOM from "react-dom/client";
import "./styles.css";
import { App } from "./app";
import { seedQueries } from "./lib/query-cache";
import { readRoute, routePath } from "./lib/navigation";
import { loadPage, prefetchPages } from "./lib/pages";
import { pageSection } from "../shared/page-files";
const initial = document.getElementById("initial-data");
if (initial?.textContent) {
  try {
    seedQueries(JSON.parse(initial.textContent));
  } catch {
    /* Fetch normally on malformed bootstrap. */
  }
  initial.remove();
}
// A deploy removes the previous build's chunks; an open tab then reloads once
// to pick up the new index.html instead of failing the lazy page.
addEventListener("vite:preloadError", (event) => {
  try {
    const last = Number(sessionStorage.getItem("bijia-chunk-reload"));
    if (Date.now() - last < 10_000) return;
    sessionStorage.setItem("bijia-chunk-reload", String(Date.now()));
  } catch {
    return;
  }
  event.preventDefault();
  location.reload();
});
// The boot shell stays until the first page's chunk is here, so no second placeholder flashes.
const section = pageSection(routePath(readRoute()));
const render = () => {
  ReactDOM.createRoot(document.getElementById("root")!).render(<App />);
  prefetchPages();
};
if (section === null) render();
else void loadPage(section).then(render, render);

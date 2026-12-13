import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { Theme } from "@radix-ui/themes";
import "./analytics"; // starts PostHog when configured
import App from "./App";
import { AuthProvider } from "./auth";
import { applyMode, savedMode } from "./theme";
// Only the color scales the app uses (lime/gray theme + status red/green/amber/blue
// + palette accents violet/teal/tomato=coral; step 9 of each is pinned to the brand palette in index.css)
// instead of styles.css, which ships all 30 scales.
import "@radix-ui/themes/tokens/base.css";
import "@radix-ui/themes/tokens/colors/lime.css";
import "@radix-ui/themes/tokens/colors/gray.css";
import "@radix-ui/themes/tokens/colors/red.css";
import "@radix-ui/themes/tokens/colors/green.css";
import "@radix-ui/themes/tokens/colors/amber.css";
import "@radix-ui/themes/tokens/colors/blue.css";
import "@radix-ui/themes/tokens/colors/violet.css";
import "@radix-ui/themes/tokens/colors/teal.css";
import "@radix-ui/themes/tokens/colors/tomato.css";
import "@radix-ui/themes/components.css";
import "@radix-ui/themes/utilities.css";
import "./radix-theme.css"; // must follow the Radix stylesheet
import "./index.css";

// Mintlify-style flat layout (small radius, hairlines). Dark by default; the sidebar /
// landing toggle switches to light (theme.tsx), saved per browser.
// After a redeploy, a tab still on the old index.html asks for page chunks that no longer
// exist: reload once to pick up the new build (the flag stops a loop if the deploy is broken).
window.addEventListener("vite:preloadError", () => {
  if (sessionStorage.getItem("chunk-reload")) return;
  sessionStorage.setItem("chunk-reload", "1");
  location.reload();
});
setTimeout(() => sessionStorage.removeItem("chunk-reload"), 10_000);

const mode = savedMode();
applyMode(mode);
ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <Theme appearance={mode} accentColor="lime" grayColor="gray" radius="small" scaling="110%">
      <BrowserRouter>
        <AuthProvider>
          <App />
        </AuthProvider>
      </BrowserRouter>
    </Theme>
  </React.StrictMode>
);

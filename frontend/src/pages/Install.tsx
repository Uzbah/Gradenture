import { ReactNode } from "react";
import { Link as RouterLink } from "react-router-dom";
import { Button, Flex, Strong, Text } from "@radix-ui/themes";
import { AuthShell, RLink } from "../components/ui";
import { device, inOtherApp, isApp, useInstall } from "../pwa";

// Public /install, the page the QR code opens: installs the website as an app, no app store.
// Android/desktop Chrome and Edge get a button; iPhones never allow one, so they get the steps.
export default function Install() {
  const { canPrompt, done, install } = useInstall();
  const on = device();

  if (isApp() || done) {
    return (
      <AuthShell title="Gradenture is installed">
        <Text as="p" size="3" color="gray" mb="5">
          {isApp() ? "You're using the app now." : "Open it from your home screen or app list, like any other app."}
        </Text>
        <Button asChild size="3"><RouterLink to="/">Continue</RouterLink></Button>
      </AuthShell>
    );
  }

  return (
    <AuthShell title="Get the Gradenture app">
      <Flex direction="column" gap="4">
        <Text as="p" size="3" color="gray">
          Free, with no app store. It opens full screen from your home screen and stays up to date by itself.
        </Text>
        {on !== "desktop" && inOtherApp() ? (
          <Steps title={`First, open this page in ${on === "ios" ? "Safari" : "Chrome"}`}>
            <li>Tap the menu (<Strong>⋯</Strong> or <Strong>⋮</Strong>) at the top or bottom of this screen.</li>
            <li>Choose <Strong>Open in browser</Strong>, or <Strong>Open in {on === "ios" ? "Safari" : "Chrome"}</Strong>.</li>
            <li>Follow the steps you see there.</li>
          </Steps>
        ) : canPrompt ? (
          <Button size="3" onClick={install}>Install app</Button>
        ) : on === "ios" ? (
          <Steps title="On your iPhone or iPad">
            <li>Tap <Strong>Share</Strong> <ShareIcon /> in the browser bar. Can't see it? Tap <Strong>⋯</Strong> first.</li>
            <li>Scroll down and tap <Strong>Add to Home Screen</Strong>.</li>
            <li>Tap <Strong>Add</Strong>, then open Gradenture from your home screen.</li>
          </Steps>
        ) : on === "android" ? (
          <Steps title="On your Android phone">
            <li>Tap the browser menu (<Strong>⋮</Strong>).</li>
            <li>Tap <Strong>Install app</Strong> or <Strong>Add to Home screen</Strong>, then confirm.</li>
            <li>Open Gradenture from your home screen.</li>
          </Steps>
        ) : (
          <InstallQr />
        )}
        {on === "ios" && <Text as="p" size="2" color="gray">You may need to log in once more inside the app.</Text>}
        <Text as="p" size="2" color="gray"><RLink to="/">Continue in the browser</RLink></Text>
      </Flex>
    </AuthShell>
  );
}

/** Scan-me card. public/install-qr.svg holds the live address + /install: make a new one if the address changes. */
export function InstallQr() {
  return (
    <Flex align="center" gap="4" className="install-qr">
      <img src="/install-qr.svg" width={148} height={148} alt="QR code that opens the Gradenture install page" />
      <Text as="p" size="2">Point your phone's camera at the code, then follow the steps on your phone.</Text>
    </Flex>
  );
}

function Steps({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <Text as="p" size="3" weight="bold" mb="2">{title}</Text>
      <ol className="install-steps">{children}</ol>
    </div>
  );
}

// The iPhone share symbol: a box with an arrow coming out of the top.
const ShareIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"
       strokeLinejoin="round" aria-hidden="true" style={{ verticalAlign: "-3px" }}>
    <path d="M12 15V3M8 7l4-4 4 4M7 11H5v10h14V11h-2" />
  </svg>
);

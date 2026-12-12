import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Text } from "@radix-ui/themes";
import { setToken } from "../api";
import { useAuth } from "../auth";
import { AuthShell, Loading, Notice, RLink } from "../components/ui";

// Supabase sends Google sign-ins back here: #access_token=...&refresh_token=... on success,
// ?error_description=... (or in the hash) when the user cancels or the provider is misconfigured.
export default function AuthCallback() {
  const { refresh } = useAuth();
  const nav = useNavigate();
  const [error, setError] = useState("");
  const ran = useRef(false); // StrictMode runs effects twice in dev; the hash is read once

  useEffect(() => {
    if (ran.current) return;
    ran.current = true;
    const hash = new URLSearchParams(window.location.hash.slice(1));
    const query = new URLSearchParams(window.location.search);
    window.history.replaceState(null, "", "/auth/callback"); // keep the tokens out of history
    const access = hash.get("access_token");
    const refreshToken = hash.get("refresh_token");
    if (!access || !refreshToken) {
      setError(hash.get("error_description") || query.get("error_description") || "Google sign-in didn't finish. Please try again.");
      return;
    }
    setToken(access, refreshToken);
    refresh()
      .then(() => nav("/", { replace: true })) // the app sends new accounts to onboarding from there
      .catch((e) => { setToken(null); setError(e.message); });
  }, []);

  if (!error) return <Loading />;
  return (
    <AuthShell title="Couldn't sign you in">
      <Notice error={error} />
      <Text as="p" size="2" color="gray" mt="4"><RLink to="/login">Back to login</RLink></Text>
    </AuthShell>
  );
}

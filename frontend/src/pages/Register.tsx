import { FormEvent, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button, Flex, Strong, Text, TextField } from "@radix-ui/themes";
import { api } from "../api";
import { useAuth } from "../auth";
import { AuthShell, Field, GoogleButton, Notice, RLink, PasswordInput } from "../components/ui";

export default function Register() {
  const { login } = useAuth();
  const nav = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(""); setBusy(true);
    try {
      const res = await api<{ verification_required: boolean }>("/auth/register", {
        method: "POST", body: { email, password },
      });
      // No verification email when the project auto-confirms: sign straight in.
      if (res.verification_required) setDone(true);
      else { await login(email, password); nav("/"); }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  if (done)
    return (
      <AuthShell title="Check your email">
        <Text as="p" color="gray">
          We sent a verification link to <Strong>{email}</Strong>. Verify your email, then{" "}
          <RLink to="/login">log in</RLink>.
        </Text>
      </AuthShell>
    );

  return (
    <AuthShell title="Create your account">
      <form onSubmit={submit}>
        <Flex direction="column" gap="4">
          <Field label="Email">
            <TextField.Root size="3" type="email" autoComplete="email" value={email}
                            onChange={(e) => setEmail(e.target.value)} required />
          </Field>
          <Field label="Password" hint="At least 8 characters">
            <PasswordInput size="3" autoComplete="new-password" minLength={8} value={password}
                            onChange={(e) => setPassword(e.target.value)} required />
          </Field>
          <Notice error={error} />
          <Button size="3" loading={busy}>Register</Button>
        </Flex>
      </form>
      <GoogleButton />
      <Text as="p" size="2" color="gray" mt="4">
        Already registered? <RLink to="/login">Log in</RLink>
      </Text>
      <Text as="p" size="1" color="gray" mt="3">
        By signing up you agree to the <RLink to="/terms">Terms</RLink> and <RLink to="/privacy">Privacy Policy</RLink>.
      </Text>
    </AuthShell>
  );
}

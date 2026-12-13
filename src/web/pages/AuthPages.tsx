import { zodResolver } from "@hookform/resolvers/zod";
import { Banner, Button, Input, SensitiveInput, Text } from "@cloudflare/kumo";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useState } from "react";
import { useForm } from "react-hook-form";
import { Link, useLocation, useNavigate } from "react-router";
import { z } from "zod";
import { Turnstile } from "../components/Turnstile";
import { api, errorMessage } from "../lib/api";

const loginSchema = z.object({ email: z.email("Enter a valid email"), password: z.string().min(1, "Enter your password") });
const registerSchema = z.object({
  name: z.string().trim().min(2, "Enter your name").max(80),
  email: z.email("Enter a valid email"),
  password: z.string().min(8, "Use at least 8 characters").max(128),
});

type Mode = "login" | "register";

function AuthForm({ mode }: { mode: Mode }) {
  const schema = mode === "login" ? loginSchema : registerSchema;
  type Values = { name?: string; email: string; password: string };
  const { register, handleSubmit, formState } = useForm<Values>({ resolver: zodResolver(schema) });
  const qc = useQueryClient();
  const navigate = useNavigate();
  const from = (useLocation().state as { from?: string } | null)?.from ?? "/";
  const [error, setError] = useState<string | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const onToken = useCallback((t: string | null) => setToken(t), []);
  const { data: config } = useQuery({
    queryKey: ["config"],
    queryFn: () => api<{ turnstileSiteKey: string }>("/api/config"),
    staleTime: Infinity,
  });
  const needsToken = Boolean(config?.turnstileSiteKey);

  async function onSubmit(values: Values) {
    setError(null);
    try {
      await api(`/api/auth/${mode}`, { method: "POST", body: values, headers: token ? { "x-turnstile-token": token } : {} });
      await qc.invalidateQueries({ queryKey: ["me"] });
      navigate(from, { replace: true });
    } catch (e) {
      setError(errorMessage(e));
      window.turnstile?.reset();
    }
  }

  const isLogin = mode === "login";
  return (
    <div className="mx-auto flex max-w-sm flex-col gap-6 py-8">
      <div className="flex flex-col gap-1">
        <h1 className="text-3xl font-bold tracking-tight">{isLogin ? "Welcome back" : "Create your account"}</h1>
        <Text variant="secondary">{isLogin ? "Sign in to see your tickets." : "Book events and keep every ticket in one place."}</Text>
      </div>
      <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4" noValidate>
        {!isLogin && <Input label="Name" autoComplete="name" error={formState.errors.name?.message} {...register("name")} />}
        <Input label="Email" type="email" autoComplete="email" error={formState.errors.email?.message} {...register("email")} />
        <SensitiveInput
          label="Password"
          autoComplete={isLogin ? "current-password" : "new-password"}
          error={formState.errors.password?.message}
          {...register("password")}
        />
        {needsToken && config && <Turnstile siteKey={config.turnstileSiteKey} onToken={onToken} />}
        {error && <Banner variant="error" title={error} />}
        <Button type="submit" variant="primary" size="lg" loading={formState.isSubmitting} disabled={needsToken && !token}>
          {isLogin ? "Sign in" : "Create account"}
        </Button>
      </form>
      <Text variant="secondary" size="sm">
        {isLogin ? "New here? " : "Already registered? "}
        <Link className="font-medium text-kumo-link underline" to={isLogin ? "/register" : "/login"} state={{ from }}>
          {isLogin ? "Create an account" : "Sign in"}
        </Link>
      </Text>
    </div>
  );
}

export const Login = () => <AuthForm mode="login" />;
export const Register = () => <AuthForm mode="register" />;

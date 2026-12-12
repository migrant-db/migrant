/** @jsxImportSource @opentui/react */
import { useRenderer, useSelectionHandler } from "@opentui/react";
import { useEffect, useRef, useState } from "react";
import { copyToClipboard } from "./clipboard.ts";
import { AuthCheckingView } from "./components/auth/auth_checking_view.tsx";
import { LoginScreen } from "./components/auth/login_screen.tsx";
import { HeroView } from "./components/shell/hero_view.tsx";
import { MainChatView } from "./components/shell/main_chat_view.tsx";
import { useShell } from "./hooks/index.ts";
import { theme } from "./theme.ts";

export interface ShellProps {
  onExit: () => void;
}

export function Shell({ onExit }: ShellProps) {
  const {
    outputs,
    live,
    status,
    input,
    setInput,
    run,
    dimensions,
    user,
    databases,
    sessions,
    currentSession,
    activeModel,
    activePopup,
    openPopup,
    closePopup,
    handleParameterSubmit,
    spinnerVisible,
    pendingQuery,
    answerQuery,
    formInputProps,
    handleSubmit,
    auth,
    viewMode,
  } = useShell(onExit);

  const renderer = useRenderer();
  const [copiedChars, setCopiedChars] = useState<number | null>(null);
  const copiedTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(copiedTimer.current), []);
  useSelectionHandler((selection) => {
    const text = selection.getSelectedText();
    if (!text.trim()) return;
    void copyToClipboard(renderer, text).then((ok) => {
      if (!ok) return;
      setCopiedChars(text.length);
      clearTimeout(copiedTimer.current);
      copiedTimer.current = setTimeout(() => setCopiedChars(null), 1500);
    });
  });


  const mainWidth = Math.max(20, dimensions.width - 4);
  const isHero = viewMode === "hero";

  if (auth.authStatus === "checking") {
    return <AuthCheckingView />;
  }

  if (auth.authStatus === "unauthenticated") {
    return (
      <LoginScreen
        onLogin={auth.triggerLogin}
        onExit={onExit}
        onCancel={auth.cancelLogin}
        isLoggingIn={auth.isLoggingIn}
        {...(auth.loginError !== null ? { loginError: auth.loginError } : {})}
        width={dimensions.width}
      />
    );
  }

  return (
    <box
      style={{
        flexDirection: "column",
        height: dimensions.height,
        overflow: "hidden",
        backgroundColor: theme.bgCanvas,
        paddingLeft: 2,
        paddingRight: 2,
        paddingTop: 1,
        paddingBottom: 1,
      }}
    >
      {isHero ? (
        <HeroView
          activeModel={activeModel}
          dimensions={dimensions}
          outputs={outputs}
          activePopup={activePopup}
          onParameterSubmit={handleParameterSubmit}
          onClosePopup={closePopup}
          onTriggerPopup={openPopup}
          databases={databases}
          sessions={sessions}
          input={input}
          onChangeInput={setInput}
          onSubmitInput={handleSubmit}
          user={user}
          runKind={run.kind}
          runLabel={run.kind !== "idle" ? run.label : undefined}
          formInputProps={formInputProps}
        />
      ) : (
        <MainChatView
          mainWidth={mainWidth}
          outputs={outputs}
          live={live}
          status={status}
          runKind={run.kind}
          runLabel={run.kind !== "idle" ? run.label : undefined}
          spinnerVisible={spinnerVisible}
          pendingQuery={pendingQuery}
          onAnswerQuery={answerQuery}
          activePopup={activePopup}
          onParameterSubmit={handleParameterSubmit}
          onClosePopup={closePopup}
          onTriggerPopup={openPopup}
          databases={databases}
          sessions={sessions}
          session={currentSession}
          activeModel={activeModel}
          input={input}
          onChangeInput={setInput}
          onSubmitInput={handleSubmit}
          user={user}
          formInputProps={formInputProps}
        />
      )}
      {copiedChars !== null && (
        <box
          style={{
            position: "absolute",
            bottom: 10,
            left: Math.floor(dimensions.width * 0.8),
            zIndex: 100,
            border: true,
            borderStyle: "rounded",
            borderColor: theme.brandLight,
            paddingLeft: 3,
            paddingRight: 3,
          }}
        >
          <text style={{ fg: theme.brandLight }}>
            <strong>{`✓ Copied ${copiedChars} chars to clipboard`}</strong>
          </text>
        </box>
      )}
    </box>
  );
}
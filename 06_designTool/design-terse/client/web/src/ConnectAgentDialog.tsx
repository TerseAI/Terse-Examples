import type { ReactNode } from "react";
import { BotIcon, CheckIcon, CopyIcon, InfoIcon } from "lucide-react";
import { backendUrl } from "@/backend";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldGroup, FieldLabel, FieldSeparator, FieldTitle } from "@/components/ui/field";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput, InputGroupTextarea } from "@/components/ui/input-group";
import { Kbd } from "@/components/ui/kbd";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useCopy } from "@/hooks/useCopy";
import type { Canvas } from "@design-terse/schemas";

const serverName = "design-terse";
const mcpUrl = `${backendUrl}/mcp`;
const isLocal = ["localhost", "127.0.0.1"].includes(new URL(mcpUrl).hostname);

const cursorInstallUrl = `cursor://anysphere.cursor-deeplink/mcp/install?name=${serverName}&config=${btoa(JSON.stringify({ url: mcpUrl }))}`;
const vscodeInstallUrl = `vscode:mcp/install?${encodeURIComponent(JSON.stringify({ name: serverName, type: "http", url: mcpUrl }))}`;

type Step = { title: string; description?: ReactNode; copy?: string; install?: { href: string; label: string } };
type Agent = { id: string; name: string; steps: Step[]; note?: { title: string; description: string } };

const signInStep = (description: ReactNode): Step => ({ title: "Sign In", description });

const agents: Agent[] = [
  {
    id: "claude-code",
    name: "Claude Code",
    steps: [
      { title: "Add the Server", description: "Run this in your terminal.", copy: `claude mcp add --transport http ${serverName} ${mcpUrl}` },
      signInStep(<>Start Claude Code, run <Kbd>/mcp</Kbd>, select {serverName}, then authenticate.</>),
    ],
  },
  {
    id: "cursor",
    name: "Cursor",
    steps: [
      { title: "Add the Server", description: "Cursor opens and asks you to confirm.", install: { href: cursorInstallUrl, label: "Add to Cursor" } },
      signInStep(<>In Cursor Settings → MCP, connect {serverName}.</>),
    ],
  },
  {
    id: "codex",
    name: "Codex",
    steps: [
      { title: "Add the Server", description: "Run this in your terminal.", copy: `codex mcp add ${serverName} --url ${mcpUrl}` },
      { title: "Sign In", description: "Opens your browser to sign in.", copy: `codex mcp login ${serverName}` },
    ],
  },
  {
    id: "claude",
    name: "Claude",
    steps: [
      { title: "Add a Custom Connector", description: "In Claude, go to Customize → Connectors → Add → Add custom connector." },
      { title: "Paste This URL", description: "Name it Design Terse.", copy: mcpUrl },
      signInStep("Click Connect and sign in with your Design Terse account."),
    ],
    note: isLocal
      ? {
          title: "Needs a Public Address",
          description: "Claude connects from Anthropic’s cloud, so it can’t reach localhost. Use Claude Code until Design Terse is deployed.",
        }
      : undefined,
  },
  {
    id: "vscode",
    name: "VS Code",
    steps: [
      { title: "Add the Server", description: "VS Code opens and asks you to confirm.", install: { href: vscodeInstallUrl, label: "Add to VS Code" } },
      signInStep(<>Sign in to {serverName} when VS Code asks.</>),
    ],
  },
  {
    id: "other",
    name: "Other",
    steps: [
      { title: "Add the Server", description: "Add a remote MCP server (Streamable HTTP) with this URL.", copy: mcpUrl },
      signInStep("Sign in with your Design Terse account when your agent asks. No API key needed."),
    ],
  },
];

/** Shows how to connect an AI agent to Design Terse's MCP server, with the quickest path for each one. */
export default function ConnectAgentDialog({ canvas }: { canvas: Canvas | null }) {
  const prompt = canvas
    ? `Using ${serverName}, design a landing page hero in a new frame on the "${canvas.name}" canvas (ID ${canvas.id}).`
    : `Using ${serverName}, list my canvases.`;

  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="outline" size="lg" className="max-sm:h-11">
          <BotIcon />
          Connect Agent
        </Button>
      </DialogTrigger>
      <DialogContent className="grid-cols-1 gap-6 sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Connect an Agent</DialogTitle>
          <DialogDescription>Let your AI agent read & design frames on your team’s canvases. It signs in as you.</DialogDescription>
        </DialogHeader>

        <Tabs defaultValue={agents[0].id} className="gap-5">
          <TabsList className="w-full">
            {agents.map((agent) => (
              <TabsTrigger key={agent.id} value={agent.id}>
                {agent.name}
              </TabsTrigger>
            ))}
          </TabsList>
          {agents.map((agent) => (
            <TabsContent key={agent.id} value={agent.id}>
              <FieldGroup className="gap-5">
                {agent.steps.map((step, i) => (
                  <StepField key={i} id={`${agent.id}-step-${i}`} number={i + 1} step={step} />
                ))}
                {agent.note && (
                  <Alert>
                    <InfoIcon />
                    <AlertTitle>{agent.note.title}</AlertTitle>
                    <AlertDescription>{agent.note.description}</AlertDescription>
                  </Alert>
                )}
              </FieldGroup>
            </TabsContent>
          ))}
        </Tabs>

        <FieldSeparator />

        <Field>
          <FieldLabel htmlFor="agent-prompt">Then Try Asking</FieldLabel>
          <CopyText id="agent-prompt" value={prompt} multiline />
        </Field>
      </DialogContent>
    </Dialog>
  );
}

function StepField({ id, number, step }: { id: string; number: number; step: Step }) {
  const title = (
    <>
      <Badge variant="secondary" className="size-5 rounded-full p-0 tabular-nums">
        {number}
      </Badge>
      {step.title}
    </>
  );
  return (
    <Field>
      {step.copy ? <FieldLabel htmlFor={id}>{title}</FieldLabel> : <FieldTitle>{title}</FieldTitle>}
      {step.description && <FieldDescription>{step.description}</FieldDescription>}
      {step.copy && <CopyText id={id} value={step.copy} />}
      {step.install && (
        <div>
          <Button asChild>
            <a href={step.install.href}>{step.install.label}</a>
          </Button>
        </div>
      )}
    </Field>
  );
}

/** Read-only text with a copy button. */
function CopyText({ id, value, multiline }: { id: string; value: string; multiline?: boolean }) {
  const { copied, copy } = useCopy();
  const button = (
    <InputGroupButton
      size={multiline ? "xs" : "icon-xs"}
      variant={multiline ? "secondary" : "ghost"}
      aria-label={copied ? "Copied" : "Copy"}
      onClick={() => copy(value)}
    >
      {copied ? <CheckIcon /> : <CopyIcon />}
      {multiline && (copied ? "Copied" : "Copy")}
    </InputGroupButton>
  );
  return multiline ? (
    <InputGroup>
      <InputGroupTextarea id={id} value={value} readOnly rows={2} className="resize-none" />
      <InputGroupAddon align="block-end" className="justify-end">
        {button}
      </InputGroupAddon>
    </InputGroup>
  ) : (
    <InputGroup>
      <InputGroupInput id={id} value={value} readOnly className="font-mono text-xs" onFocus={(event) => event.currentTarget.select()} />
      <InputGroupAddon align="inline-end">{button}</InputGroupAddon>
    </InputGroup>
  );
}

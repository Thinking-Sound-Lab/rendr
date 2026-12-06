import { AgentPrompt } from "../components/agent-prompt";
import { Close } from "../components/close";
import { Features } from "../components/features";
import { Footer } from "../components/footer";
import { Header } from "../components/header";
import { Hero } from "../components/hero";
import { Prices } from "../components/prices";
import { Questions } from "../components/questions";
import { Stats } from "../components/stats";
import { agentPrompt } from "../lib/prompt";
import { siteOrigin } from "../lib/site";

export default async function Page() {
  const origin = await siteOrigin();
  const prompt = agentPrompt(origin);
  return (
    <>
      <a className="skip" href="#product">
        Skip to the product
      </a>
      <Header />
      <main>
        <Hero prompt={prompt} />
        <Features />
        <Prices />
        <Stats />
        <AgentPrompt prompt={prompt} origin={origin} />
        <Questions />
        <Close prompt={prompt} />
      </main>
      <Footer />
    </>
  );
}

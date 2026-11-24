import { Close } from "../components/close";
import { Features } from "../components/features";
import { Footer } from "../components/footer";
import { Header } from "../components/header";
import { Hero } from "../components/hero";
import { Prices } from "../components/prices";
import { WaysIn } from "../components/ways-in";

export default function Page() {
  return (
    <>
      <a className="skip" href="#product">
        skip to the product
      </a>
      <Header />
      <main>
        <Hero />
        <Features />
        <WaysIn />
        <Prices />
        <Close />
      </main>
      <Footer />
    </>
  );
}

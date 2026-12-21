import Hero from "../components/home/Hero";
import About from "../components/home/About";
import Legacy from "../components/home/Legacy";
import Contact from "../components/home/Contact";
import Navbar from "../components/layout/Navbar";

export default function Home() {
  return (
    <main>
      <Navbar/>
      <Hero />
      <About />
      <Legacy />
      <Contact />
    </main>
  );
}
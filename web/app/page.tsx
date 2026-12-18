// Home = a stack of swappable sections (components/sections/*).
// To try a GetLayers design, replace one section component at a time.
import Hero from "@/components/sections/Hero";
import MenuGallery from "@/components/sections/MenuGallery";
import HowItWorks from "@/components/sections/HowItWorks";
import AskTheBaker from "@/components/sections/AskTheBaker";

export default function HomePage() {
  return (
    <>
      <Hero />
      <MenuGallery />
      <HowItWorks />
      <AskTheBaker />
    </>
  );
}

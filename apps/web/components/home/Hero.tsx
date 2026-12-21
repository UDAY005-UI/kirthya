import Image from "next/image";

export default function Hero() {
  return (
    <section className="relative w-full h-screen overflow-hidden">
      <Image
        src="https://res.cloudinary.com/dthpzuhja/image/upload/v1797004858/DSC06066_1_dtvjte.png"
        alt="Kirthya theme image"
        fill
        priority
        className="object-cover object-center"
      />
    </section>
  );
}
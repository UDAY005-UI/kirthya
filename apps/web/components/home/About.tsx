
import Image from "next/image";

export default function About() {
    return (
        <section className="w-full bg-[#EBE9DF] py-8 md:py-12">

            <div className="page-container flex justify-center gap-30 items-center">
                <div className="flex flex-col items-start justify-between md:gap-10">

                    <h1 className="max-w-[300px] text-3xl leading-15 tracking-widest text-[#292929] md:text-5xl font-joan">
                        OUR
                        <br />
                        REFINED
                        <br />
                        HERITAGE
                    </h1>

                    <div className="mr-[10%]">
                        <Image
                            src="https://res.cloudinary.com/dthpzuhja/image/upload/v1797010377/image_14_kjbivq.png"
                            alt="Kirthya dress collection"
                            width={400}
                            height={450}
                            className="object-cover"
                        />
                    </div>

                </div>

                <div className="mt-2 flex flex-col items-end gap-6 md:gap-10">

                    <Image
                        src="https://res.cloudinary.com/dthpzuhja/image/upload/v1797010377/image_15_qdqxpk.png"
                        alt="Kirthya fashion collection"
                        width={450}
                        height={500}
                        className="shrink-0 object-cover"
                    />

                    <p className="max-w-150 text-sm leading-relaxed text-[#292929]/90 md:text-lg font-yaldevi font-light text-justify">
                        Kirthya began with a vision to blend the beauty of
                        traditional fashion with contemporary style. Today,
                        it is a brand that celebrates femininity, individuality
                        and elegance. Our journey is shaped by a love for
                        distinctive designs and the belief that true style
                        reflects one's identity.
                    </p>

                </div>

            </div>
        </section>
    );
}


import Image from "next/image";

type ProductCardProps = {
    name: string;
    price: string;
    fabric: string;
    image: string;
    scale?: number;
};

export default function ProductCard({
    name,
    price,
    fabric,
    image,
    scale = 1,
}: ProductCardProps) {

    return (
        <div
            className="relative shrink-0 overflow-hidden rounded-3xl border border-white/20 shadow-xl"
            style={{
                width: `${350 * scale}px`,
                height: `${500 * scale}px`,
                transition: "width 100ms linear, height 100ms linear",
            }}
        >
            <div
                className="absolute inset-0 scale-110 bg-cover bg-center blur-sm"
                style={{
                    backgroundImage: `url("${image}")`,
                }}
            />

            <div
                className="relative z-10 flex h-full flex-col"
                style={{
                    padding: `${29 * scale}px`,
                }}
            >
                <div
                    className="relative w-full shrink-0 overflow-hidden rounded-[12px]"
                    style={{
                        height: `${350 * scale}px`,
                    }}
                >
                    <Image
                        src={image}
                        alt={name}
                        fill
                        unoptimized
                        sizes="415px"
                        className="object-cover"
                    />
                </div>

                <h2
                    className="mt-2 whitespace-nowrap text-center font-joan text-[#EBE9DF]"
                    style={{
                        fontSize: `${24 * scale}px`,
                        letterSpacing: `${4.3 * scale}px`,
                    }}
                >
                    {name}
                </h2>

                <div
                    className="mt-auto flex items-center justify-between gap-1 whitespace-nowrap font-yaldevi font-light text-[#EBE9DF]"
                    style={{
                        fontSize: `${12 * scale}px`,
                        letterSpacing: `${1.2 * scale}px`,
                    }}
                >
                    <span>RS. {price}</span>

                    <span className="flex items-center gap-2">
                        <Image
                            src="/fabric.png"
                            alt="Fabric"
                            width={24}
                            height={24}
                            className="object-contain"
                            style={{
                                width: `${24 * scale}px`,
                                height: `${24 * scale}px`,
                            }}
                        />
                        {fabric}
                    </span>
                </div>

            </div>
        </div>
    );
}

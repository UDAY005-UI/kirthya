import { Global, Inject, Module, OnApplicationShutdown } from "@nestjs/common";
import { createPrismaClient, PrismaClient } from "@repo/db";

@Global()
@Module({
    providers: [
        {
            provide: PrismaClient,
            useFactory: (): PrismaClient => {
                const url = process.env.DATABASE_URL;
                if (!url) {
                    throw new Error('DATABASE_URL is not set');
                }
                return createPrismaClient(url);
            },
        },
    ],
    exports: [PrismaClient],
})

export class PrismaModule implements OnApplicationShutdown {
    constructor(@Inject(PrismaClient) private readonly prisma: PrismaClient) {}

    async onApplicationShutdown(): Promise<void> {
        await this.prisma.$disconnect();
    }
}
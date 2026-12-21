import { Global, Inject, Injectable, Module } from "@nestjs/common";
import { loadEnvFiles, validateEnv, type Env } from "./env.schema";

export const ENV = Symbol("ENV");

@Injectable()
export class AppConfigService {
  constructor(@Inject(ENV) private readonly env: Env) {}

  get<K extends keyof Env>(key: K): Env[K] {
    return this.env[key];
  }

  getOrThrow<K extends keyof Env>(key: K): NonNullable<Env[K]> {
    const value = this.env[key];
    if (value === undefined || value === null) throw new Error(`Missing config: ${String(key)}`);
    return value as NonNullable<Env[K]>;
  }

  get isProduction(): boolean {
    return this.env.NODE_ENV === "production";
  }

  get isDevelopment(): boolean {
    return this.env.NODE_ENV === "development";
  }
}

@Global()
@Module({
  providers: [
    {
      provide: ENV,
      useFactory: (): Env => {
        loadEnvFiles();
        return validateEnv(process.env);
      },
    },
    AppConfigService,
  ],
  exports: [ENV, AppConfigService],
})
export class AppConfigModule {}
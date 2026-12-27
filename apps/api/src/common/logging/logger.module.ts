import { Module } from '@nestjs/common';
import type { IncomingMessage } from 'node:http';
import { LoggerModule } from 'nestjs-pino';
import { AppConfigService } from '../config/config.module';
import { resolveRequestId } from './request-id.middleware';

@Module({
  imports: [
    LoggerModule.forRootAsync({
      inject: [AppConfigService],
      useFactory: (config: AppConfigService) => ({
        pinoHttp: {
          level: config.get('LOG_LEVEL'),
          genReqId: (req, res) => resolveRequestId(req, res),
          customProps: (req: IncomingMessage) => ({
            requestId: (req as IncomingMessage & { id?: string }).id,
          }),
          autoLogging: {
            ignore: (req) => req.url === '/health',
          },
          redact: {
            paths: [
              'req.headers.authorization',
              'req.headers.cookie',
              "req.headers['x-api-key']",
              "req.headers['x-razorpay-signature']",
              "req.headers['svix-signature']",
              "res.headers['set-cookie']",
            ],
            censor: '[REDACTED]',
          },
          serializers: {
            req: (req: { id: string; method: string; url: string }) => ({
              id: req.id,
              method: req.method,
              url: req.url,
            }),
          },
          transport: config.isDevelopment
            ? {
                target: 'pino-pretty',
                options: { singleLine: true, colorize: true },
              }
            : undefined,
        },
      }),
    }),
  ],
})
export class AppLoggerModule {}

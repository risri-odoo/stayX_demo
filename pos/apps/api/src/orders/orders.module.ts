import { Module } from '@nestjs/common';
import { EventsModule } from '../events/events.module.js';
import { HaipModule } from '../haip/haip.module.js';
import { MenuModule } from '../menu/menu.module.js';
import { OrdersController } from './orders.controller.js';
import { OrdersService } from './orders.service.js';
import { GuestChannelController } from '../guest-channel/guest-channel.controller.js';
import { GuestChannelNotifier } from '../guest-channel/guest-channel-notifier.js';

@Module({
  imports: [MenuModule, EventsModule, HaipModule],
  controllers: [OrdersController, GuestChannelController],
  providers: [OrdersService, { provide: GuestChannelNotifier, useFactory: () => new GuestChannelNotifier() }],
  exports: [OrdersService],
})
export class OrdersModule {}

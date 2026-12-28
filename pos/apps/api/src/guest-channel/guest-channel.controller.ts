import { Body, Controller, HttpCode, Param, ParseUUIDPipe, Post, Res } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Roles } from '../auth/roles.decorator.js';
import { OrdersService } from '../orders/orders.service.js';
import { CancelGuestOrderDto, CreateGuestOrderDto } from './dto/guest-order.dto.js';

/**
 * Machine-to-machine channel for the StayX guest app (service account stayx-guest-channel,
 * role pos_guest_channel, scoped to its hotel by property_ids). Orders arrive as Placed and
 * show on the kitchen display and POS Recent orders like any other order.
 */
@ApiTags('guest-channel')
@Controller('guest-channel/orders')
export class GuestChannelController {
  constructor(private readonly ordersService: OrdersService) {}

  @Post()
  @Roles('pos_guest_channel')
  @ApiOperation({ summary: 'Place a guest order from the StayX guest app (idempotent on transactionId)' })
  @ApiResponse({ status: 201, description: 'Order placed' })
  @ApiResponse({ status: 200, description: 'Already placed with this transactionId: the same order' })
  @ApiResponse({ status: 400, description: 'Wrong currency, bad prices or totals' })
  @ApiResponse({ status: 409, description: 'The stay is no longer in-house in that room, or the guest is not on it' })
  async create(@Body() dto: CreateGuestOrderDto, @Res({ passthrough: true }) res: { status(code: number): unknown }) {
    const { order, created } = await this.ordersService.createFromGuestChannel(dto);
    res.status(created ? 201 : 200);
    return order;
  }

  @Post(':transactionId/cancel')
  @HttpCode(200)
  @Roles('pos_guest_channel')
  @ApiOperation({ summary: 'Cancel a guest order (only while it is still Placed)' })
  @ApiResponse({ status: 200, description: 'Cancelled (or already cancelled)' })
  @ApiResponse({ status: 409, description: 'The kitchen already accepted it' })
  cancel(@Param('transactionId', ParseUUIDPipe) transactionId: string, @Body() dto: CancelGuestOrderDto) {
    return this.ordersService.cancelFromGuestChannel(dto.propertyId, transactionId);
  }
}

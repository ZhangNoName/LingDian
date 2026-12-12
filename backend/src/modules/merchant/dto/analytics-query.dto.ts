import { BadRequestException } from '@nestjs/common';
import { Temporal } from '@js-temporal/polyfill';
import { IsTimeZone, Matches, MaxLength } from 'class-validator';
import { trendDays } from '../../inventory/trend/days';

export class AnalyticsQueryDto {
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  fromDate!: string;

  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  toDate!: string;

  @IsTimeZone()
  @Matches(/^[A-Za-z]/)
  @MaxLength(100)
  timeZone!: string;
}

export function analyticsPeriod({ fromDate, toDate, timeZone }: AnalyticsQueryDto) {
  try {
    const from = Temporal.PlainDate.from(fromDate);
    const to = Temporal.PlainDate.from(toDate);
    const length = from.until(to).days + 1;
    if (length < 1 || length > 366) throw Error('Invalid range');
    const first = from.toZonedDateTime(timeZone);
    const last = to.toZonedDateTime(timeZone);
    if (!first.toPlainDate().equals(from) || !last.toPlainDate().equals(to)) throw Error('Skipped date');

    // Subtract calendar days before converting to instants so both periods include whole local days.
    const previousStart = new Date(from.subtract({ days: length }).toZonedDateTime(timeZone).epochMilliseconds);
    const start = new Date(first.epochMilliseconds);
    const end = new Date(to.add({ days: 1 }).toZonedDateTime(timeZone).epochMilliseconds);
    return { previousStart, start, end, days: trendDays(start, end, timeZone) };
  } catch {
    throw new BadRequestException('analytics.invalidPeriod');
  }
}

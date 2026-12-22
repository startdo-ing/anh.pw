/**
 * Sunrise and sunset for a local calendar date.
 *
 * Uses the NOAA / Wikipedia sunrise equation with atmospheric refraction
 * (−0.833°). Times are rounded to the nearest minute in the given timezone.
 */

export const HO_CHI_MINH_CITY = {
  latitude: 10.8231,
  longitude: 106.6297,
} as const

export interface SunTimes {
  sunrise: string | null
  sunset: string | null
}

const RAD = Math.PI / 180
const ZENITH = -0.833

function julianDayAtMidnightUt(year: number, month: number, day: number): number {
  const a = Math.floor((14 - month) / 12)
  const y = year + 4800 - a
  const m = month + 12 * a - 3
  return (
    day +
    Math.floor((153 * m + 2) / 5) +
    365 * y +
    Math.floor(y / 4) -
    Math.floor(y / 100) +
    Math.floor(y / 400) -
    32045 -
    0.5
  )
}

function normalizeDegrees(value: number): number {
  const wrapped = value % 360
  return wrapped < 0 ? wrapped + 360 : wrapped
}

function formatLocalMinutes(totalMinutes: number): string {
  const rounded = Math.round(totalMinutes)
  const wrapped = ((rounded % 1440) + 1440) % 1440
  const hours = Math.floor(wrapped / 60)
  const minutes = wrapped % 60
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`
}

function julianToLocalMinutes(julian: number, timeZoneHours: number): number {
  const utcMinutes = (julian + 0.5 - Math.floor(julian + 0.5)) * 1440
  return utcMinutes + timeZoneHours * 60
}

/**
 * Sunrise and sunset on `year-month-day` at the given coordinates.
 * `longitude` is east-positive. Returns null times when the sun stays
 * above or below the horizon for the whole local day.
 */
export function getSunriseSunset(
  year: number,
  month: number,
  day: number,
  latitude: number,
  longitude: number,
  timeZoneHours = 7,
): SunTimes {
  const julianMidnight = julianDayAtMidnightUt(year, month, day)
  const n = Math.ceil(julianMidnight - 2451545 + 0.0008)
  const meanSolarNoon = n - longitude / 360
  const solarMeanAnomaly = normalizeDegrees(357.5291 + 0.98560028 * meanSolarNoon)
  const center =
    1.9148 * Math.sin(solarMeanAnomaly * RAD) +
    0.02 * Math.sin(2 * solarMeanAnomaly * RAD) +
    0.0003 * Math.sin(3 * solarMeanAnomaly * RAD)
  const eclipticLongitude = normalizeDegrees(solarMeanAnomaly + center + 180 + 102.9372)
  const solarTransit =
    2451545 +
    meanSolarNoon +
    0.0053 * Math.sin(solarMeanAnomaly * RAD) -
    0.0069 * Math.sin(2 * eclipticLongitude * RAD)
  const declination = Math.asin(Math.sin(eclipticLongitude * RAD) * Math.sin(23.4397 * RAD))
  const latitudeRad = latitude * RAD
  const cosHourAngle =
    (Math.sin(ZENITH * RAD) - Math.sin(latitudeRad) * Math.sin(declination)) /
    (Math.cos(latitudeRad) * Math.cos(declination))

  if (cosHourAngle > 1 || cosHourAngle < -1) {
    return { sunrise: null, sunset: null }
  }

  const hourAngle = Math.acos(cosHourAngle) / RAD
  const sunriseJulian = solarTransit - hourAngle / 360
  const sunsetJulian = solarTransit + hourAngle / 360

  return {
    sunrise: formatLocalMinutes(julianToLocalMinutes(sunriseJulian, timeZoneHours)),
    sunset: formatLocalMinutes(julianToLocalMinutes(sunsetJulian, timeZoneHours)),
  }
}

export function getHoChiMinhSunTimes(year: number, month: number, day: number): SunTimes {
  return getSunriseSunset(year, month, day, HO_CHI_MINH_CITY.latitude, HO_CHI_MINH_CITY.longitude)
}

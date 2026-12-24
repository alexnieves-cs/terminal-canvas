import type { Part } from '../contract'
import { fillSection } from '../settings/sections'
import { PhoneSettings } from './PhoneSettings'

fillSection('phone', PhoneSettings)

/** YP: pairing a phone. It stands in the settings sheet, and nowhere on the levels. */
const PhonePart: Part = () => null
export default PhonePart

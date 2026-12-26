export type Lang = 'en' | 'ar';

export type Theme = 'light' | 'dark';

export type MapStylePreset = 'default' | 'grayscale' | 'contrast' | 'satellite';

export type AppMode = 'explorer' | 'planner';

export type MobileTab = 'map' | 'lines' | 'planner' | 'more';

export type LineCategory = 'urban' | 'regional';

export type LineCategoryFilter = 'all' | LineCategory | 'favorites';

export type DirectionMode = 'outbound' | 'inbound';

export type MapPickMode =
  | 'none'
  | 'near_me'
  | 'trip_origin'
  | 'trip_destination'
  | 'reach_origin';

export type SheetSnap = 'collapsed' | 'half' | 'expanded';

export interface GeoPoint {
  lng: number;
  lat: number;
}

export interface LineStringGeometry {
  type: 'LineString';
  coordinates: [number, number][];
}

export interface BusStop {
  id: string;
  order: number;
  hub_key: string | null;
  name_en: string;
  name_ar: string;
  lat: number;
  lng: number;
}

export interface BusLine {
  id: string;
  number: string;
  category: LineCategory;
  color: string;
  price_mad: number;
  first_departure: string;
  last_departure: string;
  frequency_mins: number;
  origin_key: string;
  destination_key: string;
  stops: BusStop[];
  geometry: LineStringGeometry;
}

export interface OsmStop {
  id: string;
  lat: number;
  lng: number;
  name_en: string;
  name_ar: string;
}

export interface NearbyStopAlternative {
  stop: BusStop;
  distanceMeters: number;
  walkingMinutes: number;
  elevationGainMeters?: number;
  elevationLossMeters?: number;
  hasStairs?: boolean;
  servingLines: BusLine[];
}

export interface NearMeResult {
  userPoint: GeoPoint;
  nearestStop: BusStop;
  distanceMeters: number;
  walkingMinutes: number;
  elevationGainMeters?: number;
  elevationLossMeters?: number;
  hasStairs?: boolean;
  walkingGeometry: LineStringGeometry;
  servingLines: BusLine[];
  alternativeStops: NearbyStopAlternative[];
}

export interface TripLeg {
  line: BusLine;
  boardStop: BusStop;
  alightStop: BusStop;
  segmentGeometry: LineStringGeometry;
  stopCount: number;
  rideDistanceMeters: number;
  rideMinutes: number;
}

export interface TripItinerary {
  type: 'direct' | 'transfer';
  originPoint: GeoPoint;
  destinationPoint: GeoPoint;
  walkToBoardMeters: number;
  walkToBoardMinutes: number;
  walkToBoardGainMeters?: number;
  walkToBoardLossMeters?: number;
  walkToBoardHasStairs?: boolean;
  walkToBoardGeometry: LineStringGeometry;
  walkFromAlightMeters: number;
  walkFromAlightMinutes: number;
  walkFromAlightGainMeters?: number;
  walkFromAlightLossMeters?: number;
  walkFromAlightHasStairs?: boolean;
  walkFromAlightGeometry: LineStringGeometry;
  legs: TripLeg[];
  transferHubKey?: string;
  transferStopNameEn?: string;
  transferStopNameAr?: string;
  transferWalkMeters?: number;
  transferWalkGeometry?: LineStringGeometry;
  totalFareMad: number;
  totalMinutes: number;
  totalDistanceMeters: number;
  score: number;
}

export interface MapFocusTarget {
  seq: number;
  center?: [number, number];
  zoom?: number;
  bounds?: [[number, number], [number, number]];
  openStopId?: string;
}

export type RideAlertStage = 'riding' | 'approaching' | 'arriving' | 'passed';

export type RideGpsStatus = 'searching' | 'tracking' | 'denied' | 'unavailable' | 'error';

export interface RideGpsPosition {
  lat: number;
  lng: number;
  accuracy: number;
  heading: number | null;
  speed: number | null;
  timestamp: number;
}

export interface RideLegPlan {
  line: BusLine;
  stops: BusStop[];
  targetStopIndex: number;
  isTransferLeg: boolean;
  nextLineNumber?: string;
  nextLineColor?: string;
  segmentGeometry: LineStringGeometry;
}

export interface RideSession {
  source: 'itinerary' | 'line';
  direction?: DirectionMode;
  legs: RideLegPlan[];
  activeLegIndex: number;
}

export interface RideProgress {
  currentStopIndex: number;
  nextStopIndex: number;
  stopsRemaining: number;
  distanceToNextMeters: number | null;
  distanceToTargetMeters: number | null;
  nearestStopDistanceMeters: number | null;
  offRoute: boolean;
  stage: RideAlertStage;
}

export type AnnouncementType = 'info' | 'success' | 'warning';

export interface AnnouncementBanner {
  enabled: boolean;
  type: AnnouncementType;
  text_en: string;
  text_ar: string;
}

export interface MaintenanceConfig {
  enabled: boolean;
  message_en: string;
  message_ar: string;
}

export interface ContactConfig {
  email: string;
  github_url: string;
  updated_label_en: string;
  updated_label_ar: string;
}

export interface FeatureFlagsConfig {
  offline_map_enabled: boolean;
  report_issue_enabled: boolean;
  ride_mode_enabled: boolean;
  trip_planner_enabled: boolean;
  live_radar_enabled: boolean;
}

export interface LandmarkAliasEntry {
  pattern: string;
  en: string;
  ar: string;
}

export interface SiteConfig {
  announcement: AnnouncementBanner;
  maintenance?: MaintenanceConfig;
  contact?: ContactConfig;
  features?: FeatureFlagsConfig;
}

export interface NormalizedSiteConfig {
  announcement: AnnouncementBanner;
  maintenance: MaintenanceConfig;
  contact: ContactConfig;
  features: FeatureFlagsConfig;
}

export type LandmarkCategory =
  | 'mosque'
  | 'pharmacy'
  | 'health'
  | 'education'
  | 'bank'
  | 'market'
  | 'square'
  | 'fuel'
  | 'cafe'
  | 'landmark';

export interface StopLandmark {
  en: string;
  ar: string;
  cat: LandmarkCategory;
  dist: number;
}

export type StopLandmarksMap = Record<string, StopLandmark>;

export type TaxiStandType = 'grand' | 'petit' | 'both';

export interface GrandTaxiCorridor {
  hubKey: string;
  name_en: string;
  name_ar: string;
  fareMinMad: number;
  fareMaxMad: number;
  minutes: number;
}

export interface TaxiStand {
  id: string;
  type: TaxiStandType;
  name_en: string;
  name_ar: string;
  lat: number;
  lng: number;
  corridors?: GrandTaxiCorridor[];
}

export type LiveBusSignalType = 'live_ride' | 'passed' | 'crowded' | 'delayed';

export interface LiveBusSignal {
  id: string;
  line_number: string;
  direction: DirectionMode;
  signal_type: LiveBusSignalType;
  lat: number;
  lng: number;
  stop_name: string | null;
  updated_at: string;
}

export type ReachMode = 'time' | 'budget';

export interface ReachableStopEntry {
  stop: BusStop;
  minMinutes: number;
  minFareMad: number;
  viaLine: BusLine;
  isTransfer: boolean;
  transferLine?: BusLine;
}

export interface ReachMapResult {
  originPoint: GeoPoint;
  mode: ReachMode;
  threshold: number;
  reachableStops: ReachableStopEntry[];
  reachableHubs: ReachableStopEntry[];
  reachableLineCount: number;
  zoneGeoJson: GeoJSON.FeatureCollection<GeoJSON.Polygon | GeoJSON.MultiPolygon>;
}

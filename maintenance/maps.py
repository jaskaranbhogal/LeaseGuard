"""Google Places integration. Only place IDs survive coordinate cache expiry."""
import math
import os
import re
from datetime import timedelta
from functools import wraps

import requests
from django.http import Http404, JsonResponse
from django.utils import timezone

from inspections.storage import database
from .housing import require_consent
from .models import Property, Unit
from .views import body, endpoint, record_for, role


CATEGORIES = {'Plumbers', 'Electricians', 'HVAC technicians', 'Handymen', 'Roofers', 'Locksmiths', 'Pest control'}
PLACE_ID = re.compile(r'[A-Za-z0-9_-]{1,255}')
BASE = 'https://places.googleapis.com/v1/places'


class MapsError(Exception):
    pass


def landlord_lookup(fn):
    @endpoint(['POST'])
    @wraps(fn)
    def wrapped(request, **kwargs):
        if role(request) != 'landlord':
            return JsonResponse({'detail': 'Landlord access required.'}, status=403)
        require_consent(request)
        try:
            result = fn(request, **kwargs)
            return result if isinstance(result, JsonResponse) else JsonResponse(result)
        except MapsError as exc:
            return JsonResponse({'detail': str(exc)}, status=503)
    return wrapped


def google(path, mask, payload=None, params=None):
    key = os.environ.get('GOOGLE_PLACES_SERVER_KEY')
    if not key:
        raise MapsError('Google location search is not configured.')
    try:
        response = requests.request('GET' if payload is None else 'POST', BASE + path,
            json=payload, params=params, timeout=8,
            headers={'X-Goog-Api-Key': key, 'X-Goog-FieldMask': mask})
        if response.status_code == 429:
            raise MapsError('Google search quota reached. Try again later.')
        response.raise_for_status()
        return response.json()
    except (requests.RequestException, ValueError):
        raise MapsError('Google location search is unavailable. Try again later.') from None


def cache_point(place_id, point):
    collection = database().property_map_points
    collection.create_index('expires', expireAfterSeconds=0)
    collection.update_one({'_id': place_id}, {'$set': {'point': point,
        'expires': timezone.now() + timedelta(days=29)}}, upsert=True)


def cached_point(place_id):
    if place_id:
        row = database().property_map_points.find_one({'_id': place_id, 'expires': {'$gt': timezone.now()}})
        if row:
            return row['point']


def locate(place_id):
    point = cached_point(place_id)
    if not point:
        point = google('/' + place_id, 'location').get('location')
        if not point:
            raise MapsError('No map location is available for this address.')
        cache_point(place_id, point)
    return point


def token(data):
    value = data.get('session', '')
    if not re.fullmatch(r'[a-zA-Z0-9_-]{16,36}', value):
        raise ValueError
    return value


@landlord_lookup
def suggestions(request):
    data = body(request)
    query = data['query'].strip()
    if not 3 <= len(query) <= 200:
        raise ValueError
    result = google(':autocomplete', 'suggestions.placePrediction.placeId,suggestions.placePrediction.text',
        {'input': query, 'includedRegionCodes': ['us'], 'sessionToken': token(data),
         'includedPrimaryTypes': ['street_address', 'premise', 'subpremise']})
    return {'suggestions': [s['placePrediction'] for s in result.get('suggestions', []) if 'placePrediction' in s]}


@landlord_lookup
def address(request):
    data = body(request)
    place_id = data['placeId']
    if not PLACE_ID.fullmatch(place_id):
        raise ValueError
    result = google('/' + place_id, 'addressComponents,location,attributions', params={'sessionToken': token(data)})
    parts = {t: c for c in result.get('addressComponents', []) for t in c['types']}
    def component(name, key='longText'):
        return parts.get(name, {}).get(key, '')
    if result.get('location'):
        cache_point(place_id, result['location'])
    return dict(placeId=place_id, street=' '.join(filter(None, [component('street_number'), component('route')])),
                city=component('locality') or component('sublocality_level_1') or component('postal_town'),
                state=component('administrative_area_level_1', 'shortText'), postalCode=component('postal_code'),
                attributions=result.get('attributions', []))


@landlord_lookup
def property_location(request, property_id):
    from bson import ObjectId
    prop = Property.objects.filter(pk=ObjectId(property_id), managers=request.user).first()
    if not prop or not prop.place_id:
        raise ValueError
    return {'location': locate(prop.place_id)}


def miles(origin, dest):
    lat, lon = map(math.radians, (origin['latitude'], origin['longitude']))
    lat2, lon2 = map(math.radians, (dest['latitude'], dest['longitude']))
    a = math.sin((lat2-lat)/2)**2 + math.cos(lat)*math.cos(lat2)*math.sin((lon2-lon)/2)**2
    return 7917.52 * math.asin(math.sqrt(min(1, a)))


@landlord_lookup
def professionals(request, request_id):
    record = record_for(request, request_id)
    if not record:
        raise Http404
    prop = Unit.objects.select_related('property').get(pk=record['unit_id']).property
    data = body(request)
    category, radius = data['category'], data['radius']
    if category not in CATEGORIES or radius not in (5, 10, 15, 25):
        raise ValueError
    if not prop.place_id:
        return JsonResponse({
            'detail': 'Confirm the rental address in Properties before searching nearby.',
            'code': 'property_address_unconfirmed',
        }, status=503)
    point = locate(prop.place_id)
    mask = ','.join('places.' + key for key in ('id','displayName','location','rating','nationalPhoneNumber',
        'regularOpeningHours','websiteUri','attributions'))
    result = google(':searchText', mask, {'textQuery': category, 'pageSize': 20,
        'locationBias': {'circle': {'center': point, 'radius': radius * 1609.344}}})
    places = []
    for place in result.get('places', []):
        if place.get('location') and place.get('displayName'):
            distance = miles(point, place['location'])
            if distance <= radius:
                places.append(dict(place, miles=distance))
    return {'location': point, 'street': prop.name, 'places': sorted(places, key=lambda p: p['miles'])}

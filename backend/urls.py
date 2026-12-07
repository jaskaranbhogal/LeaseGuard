"""
URL configuration for backend project.

The `urlpatterns` list routes URLs to views. For more information please see:
    https://docs.djangoproject.com/en/4.2/topics/http/urls/
Examples:
Function views
    1. Add an import:  from my_app import views
    2. Add a URL to urlpatterns:  path('', views.home, name='home')
Class-based views
    1. Add an import:  from other_app.views import Home
    2. Add a URL to urlpatterns:  path('', Home.as_view(), name='home')
Including another URLconf
    1. Import the include() function: from django.urls import include, path
    2. Add a URL to urlpatterns:  path('blog/', include('blog.urls'))
"""
from django.contrib import admin
from django.contrib.auth import views as auth_views
from accounts import views
from inspections import views as inspection_views
from django.urls import path, include
from maintenance import views as maintenance_views
from maintenance import housing, documents, maps
from . import health
from accounts.invitation_links import preflight

handler400 = health.bad_request
handler403 = health.permission_denied
handler404 = health.not_found
handler500 = health.server_error

urlpatterns = [
    path('api/health/', health.health, name='health'),
    path('api/ready/', health.ready, name='ready'),
    path('api/housing/consent/', housing.consent),
    path('api/housing/documents/', documents.documents),
    path('api/housing/document-open/<str:grant>/', documents.open_document, name='private-document-open'),
    path('api/housing/documents/<str:document_id>/', documents.download),
    path('api/landlord/maps/suggestions/', maps.suggestions),
    path('api/landlord/maps/address/', maps.address),
    path('api/landlord/properties/<str:property_id>/location/', maps.property_location),
    path('api/landlord/maintenance/<str:request_id>/professionals/', maps.professionals),
    path('api/landlord/state/', housing.state, {'actor': 'landlord'}),
    path('api/tenant/state/', housing.state, {'actor': 'tenant'}),
    path('api/landlord/properties/', housing.properties),
    path('api/landlord/properties/<str:property_id>/', housing.property_detail),
    path('api/landlord/properties/<str:property_id>/units/', housing.add_unit),
    path('api/landlord/units/<str:unit_id>/', housing.unit_detail),
    path('api/landlord/units/<str:unit_id>/tenant/', housing.tenant_link),
    path('api/tenant/invite/<str:decision>/', housing.respond_invite),
    path('api/housing/appointments/', housing.appointments),
    path('api/housing/appointments/<str:appointment_id>/', housing.appointment_action),
    path('api/guided-inspections/', include('guided_inspections.urls')),
    path('api/maintenance/units/', maintenance_views.assigned_units),
    path('api/maintenance/', maintenance_views.requests),
    path('api/maintenance/<str:request_id>/', maintenance_views.detail),
    path('api/maintenance/<str:request_id>/photos/', maintenance_views.photos),
    path('api/maintenance/<str:request_id>/photos/<str:photo_id>/', maintenance_views.photo_detail),
    path('api/maintenance/<str:request_id>/submit/', maintenance_views.submit),
    path('api/maintenance/<str:request_id>/discard/', maintenance_views.discard),
    path('api/maintenance/<str:request_id>/status/', maintenance_views.status),
    path('api/inspections/compare/', inspection_views.compare_photo_view),
    path('api/inspections/recent/', inspection_views.recent_comparisons),
    path('api/inspections/<str:comparison_id>/photos/<str:kind>/', inspection_views.read_comparison_photo),
    path('api/inspections/<str:comparison_id>/decision/', inspection_views.set_comparison_decision),
    path('admin/', admin.site.urls),
    path('api/auth/invitation/preflight/', preflight),
    path('api/auth/csrf/', views.csrf_token),
    path('api/auth/firebase/session/', views.firebase_session),
    path('api/auth/firebase/link/', views.link_legacy_account),
    path('api/auth/role/', views.choose_role),
    path('api/auth/profile/', views.update_profile),
    path('api/auth/session/', views.session_status),
    path('api/auth/login/', views.sign_in),
    path('api/auth/register/', views.register),
    path('api/auth/logout/', views.sign_out),
    path('api/auth/password-reset/', views.password_reset),
    path('api/auth/web/password-reset/', views.web_password_reset),
    path('reset/<uidb64>/<token>/', auth_views.PasswordResetConfirmView.as_view(), name='password_reset_confirm'),
    path('reset/complete/', auth_views.PasswordResetCompleteView.as_view(), name='password_reset_complete'),
]

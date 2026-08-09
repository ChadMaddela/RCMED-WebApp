from django.urls import path, include
from rest_framework.routers import DefaultRouter
from rest_framework_simplejwt.views import TokenRefreshView
from . import views

router = DefaultRouter()
router.register(r'damages', views.RoadDamageViewSet, basename='damage')
router.register(r'projects', views.ProjectViewSet, basename='project')
router.register(r'reports', views.ReportViewSet, basename='report')

urlpatterns = [
    # Authentication
    path('auth/register/', views.register_user, name='register'),
    path('auth/login/', views.login_user, name='login'),
    path('auth/logout/', views.logout_user, name='logout'),
    path('auth/me/', views.get_current_user, name='current-user'),
    path('auth/refresh/', TokenRefreshView.as_view(), name='token-refresh'),
    path('auth/password-reset/', views.RequestPasswordResetEmail.as_view(), name='password-reset-request'),
    path('auth/password-reset-confirm/<str:uidb64>/<str:token>/', views.ResetPasswordConfirm.as_view(), name='password-reset-confirm'),

    # Analytics
    path('analytics/cross-project/', views.CrossProjectDashboardAnalyticsView.as_view(), name='cross-project-analytics'),
    path('projects/<int:project_id>/run-ai/', views.ProcessPendingMediaView.as_view(), name='execute-ai-inference'),
    path('projects/<int:project_id>/delete-media/', views.DeleteProjectMediaView.as_view(), name='delete-project-media'),

    # Admin
    path('admin/accounts/', views.manage_accounts, name='admin-accounts'),
    path('admin/accounts/<int:account_id>/', views.manage_single_account, name='admin-account-detail'),

    # Router resources
    path('', include(router.urls)),
]

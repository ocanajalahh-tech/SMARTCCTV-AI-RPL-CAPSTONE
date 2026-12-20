from django.conf import settings
from django.db import models
from django.utils import timezone


class Ship(models.Model):
    """Logical grouping for cameras (1 kapal = many cameras)."""

    code = models.SlugField(max_length=80, unique=True)
    name = models.CharField(max_length=255)
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ["name", "code"]

    def __str__(self):
        return self.name


class Camera(models.Model):
    ship = models.ForeignKey(
        Ship,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="cameras",
    )
    name = models.CharField(max_length=100)
    location = models.CharField(max_length=255, blank=True)
    stream_url = models.CharField(
        max_length=500,
        blank=True,
        help_text="RTSP / HLS URL kamera (dipakai detector service sebagai source asli).",
    )
    channel = models.IntegerField(default=1)
    gateway_stream_key = models.SlugField(max_length=120, blank=True, default="")
    is_active = models.BooleanField(default=True)

    def __str__(self):
        return self.name


class CameraRuntimeStatus(models.Model):
    """Latest detector/runtime heartbeat for each camera.

    Django web reads this row instead of opening RTSP directly.
    """

    camera = models.OneToOneField(
        Camera,
        on_delete=models.CASCADE,
        related_name="runtime_status",
    )
    streaming = models.BooleanField(default=False)
    has_frame = models.BooleanField(default=False)
    last_frame_at = models.DateTimeField(null=True, blank=True, db_index=True)
    detector_heartbeat_at = models.DateTimeField(null=True, blank=True, db_index=True)
    last_event_at = models.DateTimeField(null=True, blank=True, db_index=True)
    last_error = models.TextField(blank=True, default="")
    last_detections = models.JSONField(default=list, blank=True)
    frame_width = models.PositiveIntegerField(default=0)
    frame_height = models.PositiveIntegerField(default=0)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["camera__name", "camera_id"]

    def __str__(self):
        state = "online" if (self.streaming and self.has_frame) else ("connecting" if self.streaming else "offline")
        return f"RuntimeStatus({self.camera_id}, {state})"


class UserShipAccess(models.Model):
    """User access mapping to ships (RBAC)."""

    ROLE_VIEWER = "viewer"
    ROLE_SHIP_ADMIN = "ship_admin"
    ROLE_CHOICES = [
        (ROLE_VIEWER, "Viewer"),
        (ROLE_SHIP_ADMIN, "Ship Admin"),
    ]

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="ship_access",
    )
    ship = models.ForeignKey(
        Ship,
        on_delete=models.CASCADE,
        related_name="user_access",
    )
    role = models.CharField(max_length=20, choices=ROLE_CHOICES, default=ROLE_VIEWER)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(default=timezone.now)

    class Meta:
        unique_together = ("user", "ship")
        ordering = ["ship__name", "user__username"]

    def __str__(self):
        return f"{self.user} -> {self.ship} ({self.role})"


class DetectionEvent(models.Model):
    TYPE_APD = "apd"
    TYPE_KAPAL = "kapal"

    TYPE_CHOICES = [
        (TYPE_APD, "APD"),
        (TYPE_KAPAL, "Kapal"),
    ]

    camera = models.ForeignKey(
        Camera,
        on_delete=models.CASCADE,
        related_name="events",
    )
    label = models.CharField(max_length=255)
    timestamp = models.DateTimeField(default=timezone.now, db_index=True)
    confidence = models.FloatField(default=0.0)
    event_type = models.CharField(max_length=10, choices=TYPE_CHOICES, default=TYPE_APD)
    is_pertamina = models.BooleanField(default=False)
    count = models.PositiveIntegerField(default=1)
    x1 = models.FloatField(null=True, blank=True)
    y1 = models.FloatField(null=True, blank=True)
    x2 = models.FloatField(null=True, blank=True)
    y2 = models.FloatField(null=True, blank=True)
    thumbnail = models.BinaryField(null=True, blank=True)
    thumbnail_path = models.CharField(
        max_length=512,
        null=True,
        blank=True,
    )

    class Meta:
        ordering = ["-timestamp"]
        indexes = [
            models.Index(fields=["event_type", "timestamp"]),
            models.Index(fields=["camera", "timestamp"]),
        ]

    def __str__(self):
        return f"{self.label} @ {self.timestamp:%Y-%m-%d %H:%M}"


class WebAuthnCredential(models.Model):
    """Passkey / WebAuthn credential."""

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="webauthn_credentials",
    )
    credential_id = models.BinaryField(unique=True)
    credential_data = models.BinaryField()
    sign_count = models.PositiveIntegerField(default=0)
    nickname = models.CharField(max_length=80, blank=True)
    transports = models.JSONField(null=True, blank=True)
    created_at = models.DateTimeField(default=timezone.now)
    last_used_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-last_used_at", "-created_at"]

    def __str__(self):
        return f"Passkey({self.user})"


class LoginAccessRequest(models.Model):
    """Approval request created after password verification."""

    STATUS_EMAIL_REQUIRED = "email_required"
    STATUS_PENDING = "pending_approval"
    STATUS_APPROVED = "approved_waiting_otp"
    STATUS_REJECTED = "rejected"
    STATUS_OTP_VERIFIED = "otp_verified"
    STATUS_EXPIRED = "expired"
    STATUS_LOCKED = "locked"
    STATUS_REVOKED = "revoked"

    STATUS_CHOICES = [
        (STATUS_EMAIL_REQUIRED, "Email Required"),
        (STATUS_PENDING, "Pending Approval"),
        (STATUS_APPROVED, "Approved Waiting OTP"),
        (STATUS_REJECTED, "Rejected"),
        (STATUS_OTP_VERIFIED, "OTP Verified"),
        (STATUS_EXPIRED, "Expired"),
        (STATUS_LOCKED, "Locked"),
        (STATUS_REVOKED, "Revoked"),
    ]

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="login_access_requests",
    )
    email = models.EmailField(blank=True, default="")
    requester_name = models.CharField(max_length=160, blank=True, default="")
    status = models.CharField(max_length=32, choices=STATUS_CHOICES, default=STATUS_EMAIL_REQUIRED, db_index=True)
    requested_at = models.DateTimeField(default=timezone.now, db_index=True)
    expires_at = models.DateTimeField(db_index=True)
    decided_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="decided_login_access_requests",
    )
    decided_at = models.DateTimeField(null=True, blank=True)
    rejection_reason = models.CharField(max_length=255, blank=True, default="")
    approval_nonce = models.CharField(max_length=64, blank=True, default="")
    notification_channel = models.CharField(max_length=32, blank=True, default="")
    notification_message_id = models.CharField(max_length=128, blank=True, default="")
    notification_error = models.TextField(blank=True, default="")
    last_notification_at = models.DateTimeField(null=True, blank=True)
    ip_address = models.GenericIPAddressField(null=True, blank=True)
    user_agent = models.TextField(blank=True, default="")

    class Meta:
        ordering = ["-requested_at"]
        indexes = [
            models.Index(fields=["user", "status", "requested_at"]),
            models.Index(fields=["status", "expires_at"]),
        ]

    def __str__(self):
        return f"AccessRequest({self.user}, {self.status}, {self.email or '-'})"


class LoginOtp(models.Model):
    """One-time OTP tied to an approved login access request."""

    request = models.ForeignKey(
        LoginAccessRequest,
        on_delete=models.CASCADE,
        related_name="otps",
    )
    otp_hash = models.CharField(max_length=128)
    created_at = models.DateTimeField(default=timezone.now, db_index=True)
    expires_at = models.DateTimeField(db_index=True)
    attempts = models.PositiveIntegerField(default=0)
    verified_at = models.DateTimeField(null=True, blank=True)
    used_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["request", "created_at"]),
            models.Index(fields=["expires_at"]),
        ]

    @property
    def is_used(self):
        return self.used_at is not None

    def __str__(self):
        return f"LoginOtp(request={self.request_id}, used={self.is_used})"


class SecurityAuditLog(models.Model):
    """Security-sensitive login, approval, OTP, and logout events."""

    EVENT_LOGIN_SUCCESS = "login_success"
    EVENT_LOGIN_FAILED = "login_failed"
    EVENT_EMAIL_SUBMITTED = "email_submitted"
    EVENT_APPROVAL_CREATED = "approval_created"
    EVENT_APPROVAL_NOTIFIED = "approval_notified"
    EVENT_APPROVAL_APPROVED = "approval_approved"
    EVENT_APPROVAL_REJECTED = "approval_rejected"
    EVENT_OTP_SENT = "otp_sent"
    EVENT_OTP_FAILED = "otp_failed"
    EVENT_OTP_VERIFIED = "otp_verified"
    EVENT_SESSION_CREATED = "session_created"
    EVENT_LOGOUT = "logout"

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="security_audit_logs",
    )
    event_type = models.CharField(max_length=64, db_index=True)
    status = models.CharField(max_length=32, blank=True, default="", db_index=True)
    ip_address = models.GenericIPAddressField(null=True, blank=True)
    user_agent = models.TextField(blank=True, default="")
    metadata = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(default=timezone.now, db_index=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["event_type", "created_at"]),
            models.Index(fields=["user", "created_at"]),
        ]

    def __str__(self):
        return f"{self.event_type} {self.user or '-'} @ {self.created_at:%Y-%m-%d %H:%M:%S}"

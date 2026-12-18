// Package images gives the owner pre-signed S3 upload URLs for cake photos.
// The bucket stays private; photos are served through CloudFront (IMAGES_BASE_URL).
package images

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"fmt"
	"strings"
	"time"

	"github.com/aws/aws-sdk-go-v2/aws"
	"github.com/aws/aws-sdk-go-v2/service/s3"
)

// Allowed photo types and their file extensions.
var allowed = map[string]string{"image/jpeg": "jpg", "image/png": "png", "image/webp": "webp"}

// Uploader creates upload URLs.
type Uploader interface {
	UploadURL(ctx context.Context, cakeID, contentType string) (uploadURL, imageURL string, err error)
}

// ErrBadType is returned for unsupported content types.
var ErrBadType = fmt.Errorf("photo must be image/jpeg, image/png or image/webp")

// S3 presigns PUTs into a bucket.
type S3 struct {
	Presigner *s3.PresignClient
	Bucket    string
	BaseURL   string // e.g. https://d123.cloudfront.net (no trailing slash)
}

// UploadURL returns a 10-minute PUT URL and the public URL the photo will have.
func (u S3) UploadURL(ctx context.Context, cakeID, contentType string) (string, string, error) {
	ext, ok := allowed[contentType]
	if !ok {
		return "", "", ErrBadType
	}
	b := make([]byte, 6)
	if _, err := rand.Read(b); err != nil {
		return "", "", err
	}
	key := fmt.Sprintf("cakes/%s/%s.%s", cakeID, hex.EncodeToString(b), ext)
	req, err := u.Presigner.PresignPutObject(ctx, &s3.PutObjectInput{
		Bucket:      aws.String(u.Bucket),
		Key:         aws.String(key),
		ContentType: aws.String(contentType),
	}, s3.WithPresignExpires(10*time.Minute))
	if err != nil {
		return "", "", err
	}
	return req.URL, strings.TrimRight(u.BaseURL, "/") + "/" + key, nil
}

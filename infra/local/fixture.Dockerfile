# TEST-ONLY: the github oauth fixture (tests/fixtures/githuboauth) as an image
# for the local converge, which has no github oauth app. it is
# built only by infra/local/up.sh and never pushed for an environment.
FROM golang:1.27.4-trixie@sha256:430985542100b871e108ccc00e8dcc5eef08ca14ee5825e98ebf563d8ffec4ee AS build
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY tests/fixtures/githuboauth ./tests/fixtures/githuboauth
RUN CGO_ENABLED=0 go build -trimpath -o /out/fixture ./tests/fixtures/githuboauth/cmd/githuboauth-fixture

FROM gcr.io/distroless/static-debian13:nonroot@sha256:aafe993665bf6200db38a02c11a9351e782a84b6a45e7f33b6695638c88e3931
COPY --from=build /out/fixture /fixture
USER nonroot:nonroot
ENTRYPOINT ["/fixture"]
